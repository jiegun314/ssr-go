// Package config 是四份 YAML 的唯一入口与校验点（R24）。
//
// 设计原则与 Python 版一致：**代码执行，配置声明**。表名、字段名、必填规则、匹配规则、
// 去重字段、变更描述、日志列全部来自配置；配置写错时程序不启动，绝不静默退化成默认行为。
//
// 移植自 core/config_loader.py。这里刻意不把 YAML 解成强类型结构体：Python 版是按
// dict 逐键校验的，强类型结构体会让「值类型不对」变成 YAML 解析失败，错误文案与校验
// 顺序都会和现状不一致（tests/test_config_loader.py 逐条断言了这些文案）。
package config

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"gopkg.in/yaml.v3"

	"github.com/jiegun314/ssr-go/internal/auth"
	"github.com/jiegun314/ssr-go/internal/buildinfo"
	"github.com/jiegun314/ssr-go/internal/paths"
)

// 配置文件名。
const (
	SettingFile              = "setting.yaml"
	ImportMappingFile        = "excel_import_mapping.yaml"
	ConsolidationMappingFile = "consolidation_mapping.yaml"
	// LogColumnsFile 由 ssr-core genlogcolumns 从导出模板表头生成。
	LogColumnsFile = "log_columns.yaml"

	// SampleMappingFile 是**样本工厂专用**的列元数据（english_name / data_type /
	// allowed_values）。导入、整合、导出都不读它；它是可选文件 —— 不存在时表示
	// "样本元数据写在导入映射的列里"（老写法），程序照常运行。
	SampleMappingFile = "sample_mapping.yaml"
	// WorkflowFile 是**多人协作版**的流程配置（共享盘地址、收件人、邮件通道）。
	// 它也是可选的：缺失时程序按"本地模式/单机模式"运行。
	WorkflowFile = "workflow.yaml"
	// UsersFile 是**多人协作版**的人员名单；缺失时程序进入单机模式（全权限）。
	UsersFile = "users.yaml"
)

// 日志记录自己的列：导出模板里没有它们，但表缺了它们就存不下应用写的东西。
const (
	LogStatusColumn = "status"
)

// LogOperationColumns 是应用级操作写入的两列。
var LogOperationColumns = []string{"operation", "details"}

// TransformTypes 是字段循环认识的 transform 类型。
var TransformTypes = []string{"direct", "first_not_null", "concatenate", DateOffsetTransform}

// DateOffsetTransform 是按**运行日**算出来的日期列（例如 DI Record Publish Date = 今天 + 1 天）。
// 它不读来源表，值只取决于整合/导出运行的那一天。
const DateOffsetTransform = "date_offset"

// ChangeDescriptionTransform 是由变更比较派生出来的列（不是从来源表读的）。
const ChangeDescriptionTransform = "change_description"

// RecordActionTransform 是"这条记录对数据库来说是新增还是修改"的派生列
// （数据要求：Choose Action 只能是 Add 或 Modify，不可能为空）。
const RecordActionTransform = "record_action"

// NoMatchActions 是来源没有基准记录时的四种动作（R13）。
var NoMatchActions = []string{"emit_incomplete", "empty", "skip", "error"}

// MergeRecordOrders 是 merge_records.order 的允许值：
// source = 来源表顺序，sorted = 合并后按渲染出来的文本字典序。
var MergeRecordOrders = []string{"source", "sorted"}

// ChangeIdentityReference 是唯一被接受的比较身份写法。
const ChangeIdentityReference = "duplicate_check"

// ChangeDescriptionModes 是自动生成描述 vs 沿用来源文本。
var ChangeDescriptionModes = []string{"auto", "source"}

// MissingDescriptionActions 是 source 模式下来源没填描述时的两种处理。
var MissingDescriptionActions = []string{"error", "empty"}

// ChangeDescriptionPlaceholders 是 auto 模板允许使用的占位符。
var ChangeDescriptionPlaceholders = []string{"column", "chinese_name"}

// CleanupOnStartupEnv 可以在一次运行里覆盖 startup.cleanup_on_startup（R9）。
const CleanupOnStartupEnv = "SSR_CLEANUP_ON_STARTUP"

// Error 说明配置违反了它的契约；程序启动时直接失败，不带着错误配置运行。
type Error struct {
	Message string
}

func (e *Error) Error() string { return e.Message }

func errorf(format string, arguments ...any) *Error {
	return &Error{Message: fmt.Sprintf(format, arguments...)}
}

// Loader 从一个配置目录加载全部 YAML。
type Loader struct {
	// Resolver 提供「相对 project_root」的路径策略（AGENTS.md §4.3）。
	Resolver paths.Resolver
	// Bootstrapped 记录本次补齐过的文件（配置文件缺失时从 defaults/ 复制过来的），
	// 交给启动日志说明情况。
	Bootstrapped []string
	// Migrated 记录本次迁移更新过的文件（defaults 中有新配置项合并入正式配置）。
	Migrated []string
}

// DefaultsDirectory 是发布包里默认配置所在子目录：config/defaults/*.yaml。
// 发布包只带默认文件，正式名文件由第一次运行按需生成 —— 这样解压覆盖升级
// 永远不会覆盖用户改过的配置。
const DefaultsDirectory = "defaults"

// ConfigFileNames 是四份 YAML 的固定名字（顺序即启动校验顺序）。
var ConfigFileNames = []string{
	SettingFile, ImportMappingFile, ConsolidationMappingFile, LogColumnsFile,
}

// OptionalFileNames 是多人协作版的两份可选配置：发布包里有默认文件时，
// 第一次运行会把它们复制成正式名（用户可以直接编辑）；没有默认文件就不生成
// （缺 users.yaml = 单机模式、缺 workflow.yaml = 本地模式，向后兼容）。
var OptionalFileNames = []string{UsersFile, WorkflowFile}

// NewLoader 用与 Python 版相同的规则解析配置目录：显式参数 > UDI_CONFIG_DIR >
// 可执行文件同级的 config/。
//
// 解析完成后会先补齐缺失的配置文件（见 ensureConfigFiles）：只补"不存在"的，
// 存在但读不懂的一律留着让 ValidateAll 报错，绝不覆盖用户改过的内容。
func NewLoader(explicitConfigDir string) (*Loader, error) {
	resolver, err := paths.New(explicitConfigDir)
	if err != nil {
		return nil, err
	}
	loader := &Loader{Resolver: resolver}
	bootstrapped, err := loader.ensureConfigFiles()
	if err != nil {
		return nil, err
	}
	loader.Bootstrapped = bootstrapped
	report, err := loader.MigrateConfigFiles()
	if err != nil {
		return nil, err
	}
	if report != nil {
		loader.Migrated = report.MigratedFiles
	}
	return loader, nil
}

// ensureConfigFiles 把缺失的配置文件从默认文件复制出来，返回补齐的文件名列表。
//
// 判据只有一条：**文件不存在**。存在但解析/校验失败的文件不动 —— 那种情况要按
// R24 报错并拒绝启动，而不是悄悄用默认值覆盖用户改过的内容。
// 默认文件按两级找：配置目录里的 defaults/ → 可执行文件同级 config/defaults/
// （UDI_CONFIG_DIR 指到别处时，默认文件仍来自程序自带的这一份）。
func (loader *Loader) ensureConfigFiles() ([]string, error) {
	missing := make([]string, 0, len(ConfigFileNames)+len(OptionalFileNames))
	for _, name := range ConfigFileNames {
		if _, err := os.Stat(loader.Resolver.ConfigFile(name)); err != nil {
			if !errors.Is(err, os.ErrNotExist) {
				return nil, errorf("Configuration file not readable: %s: %v", loader.Resolver.ConfigFile(name), err)
			}
			missing = append(missing, name)
		}
	}
	// 可选文件只在"有默认文件"时补齐；没有默认文件就保持缺失（单机/本地模式）
	optional := make([]string, 0, len(OptionalFileNames))
	for _, name := range OptionalFileNames {
		if _, err := os.Stat(loader.Resolver.ConfigFile(name)); err != nil {
			if !errors.Is(err, os.ErrNotExist) {
				return nil, errorf("Configuration file not readable: %s: %v", loader.Resolver.ConfigFile(name), err)
			}
			optional = append(optional, name)
		}
	}
	if len(missing) == 0 && len(optional) == 0 {
		return nil, nil
	}
	defaultsDirectory, ok := loader.defaultsDirectory()
	if !ok {
		// 没有默认文件可补：保持原来的"缺文件就报错"行为，由 LoadYAML 给出准确文案。
		return nil, nil
	}
	bootstrapped := make([]string, 0, len(missing)+len(optional))
	for _, name := range append(append([]string{}, missing...), optional...) {
		source := filepath.Join(defaultsDirectory, name)
		content, err := os.ReadFile(source)
		if err != nil {
			// 默认文件本身缺了：核心文件交给 LoadYAML 报"配置找不到"；可选文件直接跳过。
			continue
		}
		target := loader.Resolver.ConfigFile(name)
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return nil, errorf("Failed to create configuration folder: %v", err)
		}
		if err := os.WriteFile(target, content, 0o644); err != nil {
			return nil, errorf("Failed to write configuration file %s: %v", target, err)
		}
		bootstrapped = append(bootstrapped, name)
	}
	return bootstrapped, nil
}

// defaultsDirectory 找默认配置目录：配置目录里的 defaults/ 优先，
// 其次看程序自带的那一份（可执行文件同级的 config/defaults/）。
func (loader *Loader) defaultsDirectory() (string, bool) {
	candidates := []string{filepath.Join(loader.Resolver.ConfigDir, DefaultsDirectory)}
	if base := paths.BaseDirectory(); base != "" && base != loader.Resolver.ProjectRoot {
		candidates = append(candidates, filepath.Join(base, "config", DefaultsDirectory))
	}
	for _, candidate := range candidates {
		if info, err := os.Stat(candidate); err == nil && info.IsDir() {
			return candidate, true
		}
	}
	return "", false
}

// ConfigDir 是四份 YAML 所在目录。
func (loader *Loader) ConfigDir() string { return loader.Resolver.ConfigDir }

// LoadYAML 读一份 YAML 并要求它的根是一个映射。
func (loader *Loader) LoadYAML(fileName string) (map[string]any, error) {
	path := loader.Resolver.ConfigFile(fileName)
	content, err := os.ReadFile(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil, errorf("Configuration file not found: %s", path)
		}
		return nil, errorf("Configuration file not readable: %s: %v", path, err)
	}
	var decoded any
	if err := yaml.Unmarshal(content, &decoded); err != nil {
		return nil, errorf("Invalid YAML in %s: %v", path, err)
	}
	document, ok := decoded.(map[string]any)
	if !ok {
		return nil, errorf("Configuration root must be a mapping: %s", path)
	}
	return document, nil
}

// LoadSetting 读 config/setting.yaml。
func (loader *Loader) LoadSetting() (map[string]any, error) {
	return loader.LoadYAML(SettingFile)
}

// LoadImportMapping 读 config/excel_import_mapping.yaml。
func (loader *Loader) LoadImportMapping() (map[string]any, error) {
	imports, err := loader.LoadYAML(ImportMappingFile)
	if err != nil {
		return nil, err
	}
	loader.mergeSampleHints(imports)
	return imports, nil
}

// loadYAMLAt 读指定路径的 YAML（LoadYAML 的"路径已定"版本）。
func (loader *Loader) loadYAMLAt(path string, label string) (map[string]any, error) {
	content, err := os.ReadFile(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil, errorf("Configuration file not found: %s", path)
		}
		return nil, errorf("Configuration file not readable: %s: %v", path, err)
	}
	var decoded any
	if err := yaml.Unmarshal(content, &decoded); err != nil {
		return nil, errorf("Invalid YAML in %s: %v", path, err)
	}
	value, ok := decoded.(map[string]any)
	if !ok {
		return nil, errorf("%s is not a mapping: %s", label, path)
	}
	return value, nil
}

// LoadSampleMapping 读 config/sample_mapping.yaml；没有时返回 nil（可选文件）。
//
// 查找顺序：正式名文件 → config/defaults/ 下的默认文件（**只读，不生成正式名文件**）。
// 后者是为"全新安装"准备的：启动补齐只处理四份行为配置，样本元数据不进那一套，
// 所以新装环境里应该直接用包里的默认文件 —— 否则样本工厂会拿不到元数据。
func (loader *Loader) LoadSampleMapping() (map[string]any, error) {
	path := loader.Resolver.ConfigFile(SampleMappingFile)
	if _, err := os.Stat(path); err != nil {
		fallback := filepath.Join(loader.Resolver.ConfigDir, DefaultsDirectory, SampleMappingFile)
		if _, fallbackErr := os.Stat(fallback); fallbackErr != nil {
			return nil, nil
		}
		path = fallback
	}
	return loader.loadYAMLAt(path, SampleMappingFile)
}

// mergeSampleHints 把 sample_mapping.yaml 的条目合并回每一列的 sample: 子块。
//
// 为什么合并：internal/sample 读的是"列的 sample 子块"（老配置是平铺在列上的顶层键），
// 合并之后样本工厂一行都不用改，而导入映射里只剩运行期真正读的键。
// 专用文件的条目**优先于**内联子块 —— 它才是样本元数据的家。
func (loader *Loader) mergeSampleHints(imports map[string]any) {
	samples, err := loader.LoadSampleMapping()
	if err != nil || samples == nil {
		return
	}
	sourceSamples, _ := samples["sources"].(map[string]any)
	if len(sourceSamples) == 0 {
		return
	}
	sources, _ := imports["sources"].(map[string]any)
	for sourceName, rawHints := range sourceSamples {
		hints, _ := rawHints.(map[string]any)
		source, _ := sources[sourceName].(map[string]any)
		if len(hints) == 0 || source == nil {
			continue
		}
		columns, _ := source["columns"].([]any)
		for _, rawColumn := range columns {
			column, _ := rawColumn.(map[string]any)
			if column == nil {
				continue
			}
			dbField, _ := column["db_field"].(string)
			hint, present := hints[dbField]
			if !present {
				continue
			}
			column["sample"] = hint
		}
	}
}

// LoadWorkflow 读 config/workflow.yaml；没有时返回 nil（可选文件）。
func (loader *Loader) LoadWorkflow() (map[string]any, error) {
	path := loader.Resolver.ConfigFile(WorkflowFile)
	if _, err := os.Stat(path); err != nil {
		fallback := filepath.Join(loader.Resolver.ConfigDir, DefaultsDirectory, WorkflowFile)
		if _, fallbackErr := os.Stat(fallback); fallbackErr != nil {
			return nil, nil
		}
		path = fallback
	}
	return loader.loadYAMLAt(path, WorkflowFile)
}

// LoadUsers 读 config/users.yaml；没有时返回 nil（可选文件，缺失 = 单机模式）。
func (loader *Loader) LoadUsers() (map[string]any, error) {
	path := loader.Resolver.ConfigFile(UsersFile)
	if _, err := os.Stat(path); err != nil {
		fallback := filepath.Join(loader.Resolver.ConfigDir, DefaultsDirectory, UsersFile)
		if _, fallbackErr := os.Stat(fallback); fallbackErr != nil {
			return nil, nil
		}
		path = fallback
	}
	return loader.loadYAMLAt(path, UsersFile)
}

// LoadConsolidationMapping 读 config/consolidation_mapping.yaml。
func (loader *Loader) LoadConsolidationMapping() (map[string]any, error) {
	return loader.LoadYAML(ConsolidationMappingFile)
}

// LoadLogColumnsDefinition 读 config/log_columns.yaml 的分组原样。
func (loader *Loader) LoadLogColumnsDefinition() (map[string]any, error) {
	return loader.LoadYAML(LogColumnsFile)
}

// LogColumns 把 before + columns + after 合成日志记录的列顺序（R22）。
// 顺序即写入顺序、查询顺序与日志回顾的显示顺序。
func LogColumns(definition map[string]any) []string {
	columns := []string{}
	for _, group := range []string{"before", "columns", "after"} {
		entries, ok := definition[group].([]any)
		if !ok {
			continue
		}
		for _, entry := range entries {
			if text, ok := entry.(string); ok {
				columns = append(columns, text)
			}
		}
	}
	return columns
}

// LoadLogColumns 返回日志记录的列顺序。
func (loader *Loader) LoadLogColumns() ([]string, error) {
	definition, err := loader.LoadLogColumnsDefinition()
	if err != nil {
		return nil, err
	}
	return LogColumns(definition), nil
}

// LoadCleanupOnStartup 决定启动时是否清空暂存表（R9）。
//
// 环境变量优先于配置文件：发布包保持 cleanup_on_startup: true，让每次会话都从空的暂存表
// 开始；开发者想保留上一次导入的数据时，用 SSR_CLEANUP_ON_STARTUP 覆盖这一次运行，
// 而不是去改被跟踪的配置文件。取值写错直接报配置错误，不静默取默认值。
func (loader *Loader) LoadCleanupOnStartup() (bool, error) {
	if override, present := os.LookupEnv(CleanupOnStartupEnv); present && strings.TrimSpace(override) != "" {
		return ParseBoolean(override, CleanupOnStartupEnv)
	}
	setting, err := loader.LoadSetting()
	if err != nil {
		return false, err
	}
	startup, _ := setting["startup"].(map[string]any)
	if startup == nil {
		return true, nil
	}
	configured, present := startup["cleanup_on_startup"]
	if !present {
		return true, nil
	}
	value, ok := configured.(bool)
	if !ok {
		return true, nil
	}
	return value, nil
}

// ParseBoolean 解析 true/false、1/0、yes/no、on/off（大小写不敏感）。
func ParseBoolean(value string, source string) (bool, error) {
	normalized := strings.ToLower(strings.TrimSpace(value))
	switch normalized {
	case "1", "true", "yes", "on":
		return true, nil
	case "0", "false", "no", "off":
		return false, nil
	default:
		return false, errorf("%s must be a boolean value, got: %q", source, value)
	}
}

// LoadDuplicateCheckIdentityFields 返回判断「这条结果是否已经存在」的列（R19）。
func (loader *Loader) LoadDuplicateCheckIdentityFields() ([]string, error) {
	consolidation, err := loader.LoadConsolidationMapping()
	if err != nil {
		return nil, err
	}
	dataset, err := requireMapping(consolidation["target_dataset"], "consolidation.target_dataset")
	if err != nil {
		return nil, err
	}
	duplicateCheck, _ := dataset["duplicate_check"].(map[string]any)
	fields, _ := duplicateCheck["identity_fields"].([]any)
	return stringList(fields), nil
}

// ChangeDescriptionRule 是派生列的比较规则（R18）。
type ChangeDescriptionRule struct {
	Field          string
	Fields         []string
	Labels         map[string]string
	IdentityFields []string
	CompareFields  any
	IgnoreFields   []string
	OnNewRecord    string
	OnNoChange     string
	OnOtherChange  map[string]any

	// ActionField 是动作派生列（Choose Action）：库里没有同一身份 → ActionOnNewRecord，
	// 已经有 → ActionOnStoredRecord。两者共用同一套身份字段（duplicate_check.identity_fields）。
	ActionField          string
	ActionOnNewRecord    string
	ActionOnStoredRecord string
}

// LoadChangeDescriptionRule 解析由变更比较派生的导出列；没有该列时返回 nil。
//
// 身份字段直接引用 duplicate_check.identity_fields，所以重复判定与变更比较不会各维护
// 一份字段列表而漂移。
func (loader *Loader) LoadChangeDescriptionRule() (*ChangeDescriptionRule, error) {
	consolidation, err := loader.LoadConsolidationMapping()
	if err != nil {
		return nil, err
	}
	dataset, err := requireMapping(consolidation["target_dataset"], "consolidation.target_dataset")
	if err != nil {
		return nil, err
	}
	fields, _ := dataset["fields"].(map[string]any)
	// 导出列顺序来自配置声明顺序（不是 map 的字母序）：变更描述按这个顺序罗列差异项。
	fieldNames := mappingKeys(fields)
	if document, docErr := loader.LoadDocument(ConsolidationMappingFile); docErr == nil {
		if declared := document.Keys("target_dataset", "fields"); len(declared) > 0 {
			fieldNames = declared
		}
	}

	// 一趟扫完两列：变更描述（change_description）与记录动作（record_action）。
	// 两列都可能单独存在，所以不能边扫边返回。
	descriptionField, descriptionTransform := "", map[string]any{}
	actionField, actionTransform := "", map[string]any{}
	for _, fieldName := range fieldNames {
		definition, _ := fields[fieldName].(map[string]any)
		transform, _ := definition["transform"].(map[string]any)
		transformType, _ := transform["type"].(string)
		switch transformType {
		case ChangeDescriptionTransform:
			if descriptionField == "" {
				descriptionField, descriptionTransform = fieldName, transform
			}
		case RecordActionTransform:
			if actionField == "" {
				actionField, actionTransform = fieldName, transform
			}
		}
	}
	if descriptionField == "" && actionField == "" {
		return nil, nil
	}
	identityFields, err := loader.LoadDuplicateCheckIdentityFields()
	if err != nil {
		return nil, err
	}
	labels := map[string]string{}
	for name, raw := range fields {
		item, _ := raw.(map[string]any)
		label, _ := item["chinese_name"].(string)
		if label == "" {
			label = name
		}
		labels[name] = label
	}
	compareFields, present := descriptionTransform["compare_fields"]
	if !present {
		compareFields = "all"
	}
	onNewRecord, _ := descriptionTransform["on_new_record"].(string)
	onNoChange, _ := descriptionTransform["on_no_change"].(string)
	onOtherChange, _ := descriptionTransform["on_other_change"].(map[string]any)
	actionOnNewRecord, _ := actionTransform["on_new_record"].(string)
	actionOnStored, _ := actionTransform["on_stored_record"].(string)
	return &ChangeDescriptionRule{
		Field:                descriptionField,
		Fields:               fieldNames,
		Labels:               labels,
		IdentityFields:       identityFields,
		CompareFields:        compareFields,
		IgnoreFields:         stringList(descriptionTransform["ignore_fields"]),
		OnNewRecord:          onNewRecord,
		OnNoChange:           onNoChange,
		OnOtherChange:        onOtherChange,
		ActionField:          actionField,
		ActionOnNewRecord:    actionOnNewRecord,
		ActionOnStoredRecord: actionOnStored,
	}, nil
}

// ResolvePath 把配置里的路径解析成绝对路径（相对配置目录的父目录）。
func (loader *Loader) ResolvePath(configuredPath string) string {
	return loader.Resolver.Resolve(configuredPath)
}

// ValidateAll 在启动时整体校验四份配置（R24）：任何一处不合法都让程序拒绝启动。
//
// 校验顺序与 Python 版一致（setting → import → consolidation → log columns），
// 因此「先报哪个错」也是一致的。
func (loader *Loader) ValidateAll() error {
	setting, err := loader.LoadSetting()
	if err != nil {
		return err
	}
	imports, err := loader.LoadImportMapping()
	if err != nil {
		return err
	}
	consolidation, err := loader.LoadConsolidationMapping()
	if err != nil {
		return err
	}
	if err := loader.ValidateSetting(setting); err != nil {
		return err
	}
	if err := loader.ValidateImportMapping(imports); err != nil {
		return err
	}
	if err := loader.ValidateSampleMapping(imports); err != nil {
		return err
	}
	if err := loader.ValidateConsolidationMapping(consolidation, imports, setting); err != nil {
		return err
	}
	definition, err := loader.LoadLogColumnsDefinition()
	if err != nil {
		return err
	}
	if err := loader.ValidateLogColumns(definition, setting, consolidation); err != nil {
		return err
	}
	// 多人协作版的两份可选配置：存在就校验（缺失 = 单机/本地模式）
	users, err := loader.LoadUsers()
	if err != nil {
		return err
	}
	if _, err := auth.ParseUsers(users); err != nil {
		return fmt.Errorf("users.yaml：%w", err)
	}
	workflow, err := loader.LoadWorkflow()
	if err != nil {
		return err
	}
	return ValidateWorkflow(workflow)
}

// ValidateWorkflow 校验 workflow.yaml：share.root 必须是绝对路径/UNC，
// on_new_version_during_run 只能是 warn / auto_rerun / block。
func ValidateWorkflow(document map[string]any) error {
	if document == nil {
		return nil
	}
	shareBlock, _ := document["share"].(map[string]any)
	root, _ := shareBlock["root"].(string)
	root = strings.TrimSpace(root)
	if root != "" && !strings.HasPrefix(root, `\\`) && !filepath.IsAbs(root) {
		return fmt.Errorf("workflow.yaml 的 share.root 必须是绝对路径或 UNC：%s", root)
	}
	recipients, _ := document["recipients"].(map[string]any)
	for key, value := range recipients {
		list, _ := value.([]any)
		for _, item := range list {
			address, _ := item.(string)
			address = strings.TrimSpace(address)
			if address == "" {
				continue
			}
			if !strings.Contains(address, "@") || strings.ContainsAny(address, " \t") {
				return fmt.Errorf("workflow.yaml 的 recipients.%s 里有不合法的邮箱：%s", key, address)
			}
		}
	}
	email, _ := document["email"].(map[string]any)
	transport, _ := email["transport"].(string)
	switch strings.TrimSpace(transport) {
	case "", "disabled", "outlook", "smtp", "graph", "outbox":
		// smtp / graph / outbox 是旧版占位值，保留可读（当前只实现 outlook）
	default:
		return fmt.Errorf("workflow.yaml 的 email.transport 只能是 disabled / outlook：%s", transport)
	}
	sendMode, _ := email["send_mode"].(string)
	switch strings.TrimSpace(sendMode) {
	case "", "send", "draft":
	default:
		return fmt.Errorf("workflow.yaml 的 email.send_mode 只能是 send / draft：%s", sendMode)
	}
	consolidation, _ := document["consolidation"].(map[string]any)
	strategy, _ := consolidation["on_new_version_during_run"].(string)
	switch strings.TrimSpace(strategy) {
	case "", "warn", "auto_rerun", "block":
		return nil
	}
	return fmt.Errorf("workflow.yaml 的 consolidation.on_new_version_during_run 只能是 warn / auto_rerun / block：%s", strategy)
}

// --- 取值与断言的小工具（对应 Python 版的 dict.get / isinstance 组合） ---

func requireMapping(value any, path string) (map[string]any, error) {
	if mapping, ok := value.(map[string]any); ok {
		return mapping, nil
	}
	return nil, errorf("%s must be a mapping", path)
}

func asString(value any) (string, bool) {
	text, ok := value.(string)
	return text, ok
}

func stringList(value any) []string {
	entries, ok := value.([]any)
	if !ok {
		return nil
	}
	results := make([]string, 0, len(entries))
	for _, entry := range entries {
		if text, ok := entry.(string); ok {
			results = append(results, text)
		}
	}
	return results
}

// stringListStrict 要求列表里的每一项都是字符串（配置校验用）。
func stringListStrict(value any) ([]string, bool) {
	entries, ok := value.([]any)
	if !ok {
		return nil, false
	}
	results := make([]string, 0, len(entries))
	for _, entry := range entries {
		text, ok := entry.(string)
		if !ok {
			return nil, false
		}
		results = append(results, text)
	}
	return results, true
}

func mappingKeys(mapping map[string]any) []string {
	keys := make([]string, 0, len(mapping))
	for key := range mapping {
		keys = append(keys, key)
	}
	return keys
}

func contains(values []string, wanted string) bool {
	for _, value := range values {
		if value == wanted {
			return true
		}
	}
	return false
}

// IsVersionString 让本包不必重复引入 buildinfo 的判定规则。
func IsVersionString(value any) bool { return buildinfo.IsVersionString(value) }
