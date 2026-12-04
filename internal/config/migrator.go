package config

import (
	"bytes"
	"crypto/sha256"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/jiegun314/ssr-go/internal/configsnapshot"
	"gopkg.in/yaml.v3"
)

// MigrationReport 记录本次配置迁移的结果。
type MigrationReport struct {
	MigratedFiles []string            `json:"migrated_files"` // 发生更新的配置文件
	AddedKeys     map[string][]string `json:"added_keys"`     // 各文件新增的配置键路径（如 ["auto_update"]）
	BackupDir     string              `json:"backup_dir"`     // 迁移前创建的快照目录
	UpdatedLog    bool                `json:"updated_log"`    // log_columns.yaml 是否已从默认配置刷新
}

// MigrateConfigFiles 扫描 defaults/ 目录，将新版本新增的配置项非破坏性地合入用户的正式配置文件中。
//
// 核心规则：
//  1. users.yaml 永不合并（保留人员独立性）。
//  2. log_columns.yaml 属于模板衍生配置，若与 defaults/ 的 hash 不一致，安全更新并留快照。
//  3. 其余 YAML（setting.yaml, workflow.yaml, excel_import_mapping.yaml, consolidation_mapping.yaml, sample_mapping.yaml）：
//     递归对比 Mapping 节点。若 defaults 中有某键而用户配置中缺失，则将该键及其值节点（含完整注释与缩进）追加到用户对应节点中；
//     用户已有的配置项与自定义取值绝对不动。
//  4. 若产生修改，先调用 configsnapshot 留下快照，再安全写回，并调用 loader.ValidateAll() 校验。
//     若校验失败，自动从快照还原并返回错误。
func (loader *Loader) MigrateConfigFiles() (*MigrationReport, error) {
	defaultsDir, ok := loader.defaultsDirectory()
	if !ok {
		return nil, nil
	}

	configDir := loader.Resolver.ConfigDir
	report := &MigrationReport{
		AddedKeys: make(map[string][]string),
	}

	filesToWrite := make(map[string][]byte)

	// 1. 检查 log_columns.yaml
	defaultLogPath := filepath.Join(defaultsDir, LogColumnsFile)
	userLogPath := filepath.Join(configDir, LogColumnsFile)
	if defaultLogBytes, err := os.ReadFile(defaultLogPath); err == nil {
		if userLogBytes, err := os.ReadFile(userLogPath); err == nil {
			if sha256.Sum256(defaultLogBytes) != sha256.Sum256(userLogBytes) {
				filesToWrite[LogColumnsFile] = defaultLogBytes
				report.UpdatedLog = true
				report.MigratedFiles = append(report.MigratedFiles, LogColumnsFile)
			}
		}
	}

	// 2. 检查可合并的 YAML 映射文件（排除 users.yaml 和 log_columns.yaml）
	mergeableFiles := []string{
		SettingFile,
		WorkflowFile,
		ImportMappingFile,
		ConsolidationMappingFile,
		SampleMappingFile,
	}

	for _, fileName := range mergeableFiles {
		defaultPath := filepath.Join(defaultsDir, fileName)
		userPath := filepath.Join(configDir, fileName)

		defaultBytes, err := os.ReadFile(defaultPath)
		if err != nil {
			continue // 默认文件不存在则跳过
		}
		userBytes, err := os.ReadFile(userPath)
		if err != nil {
			continue // 用户文件不存在（交给 ensureConfigFiles 或保持缺失）
		}

		var defaultDoc yaml.Node
		if err := yaml.Unmarshal(defaultBytes, &defaultDoc); err != nil {
			continue // 默认文件不合法则跳过
		}
		var userDoc yaml.Node
		if err := yaml.Unmarshal(userBytes, &userDoc); err != nil {
			continue // 用户文件语法不合法则不强行修改，留给 ValidateAll 报告
		}

		if len(defaultDoc.Content) == 0 || len(userDoc.Content) == 0 {
			continue
		}

		defRoot := defaultDoc.Content[0]
		userRoot := userDoc.Content[0]
		if defRoot.Kind != yaml.MappingNode || userRoot.Kind != yaml.MappingNode {
			continue
		}

		var addedKeys []string
		mergeMappingNodes(userRoot, defRoot, "", &addedKeys)
		if fileName == ConsolidationMappingFile {
			upgradeMedicalInsuranceCodeField(userRoot, defRoot, &addedKeys)
		}

		if len(addedKeys) > 0 {
			var buf bytes.Buffer
			enc := yaml.NewEncoder(&buf)
			enc.SetIndent(2)
			if err := enc.Encode(&userDoc); err != nil {
				return nil, fmt.Errorf("编码迁移后的 %s 失败：%w", fileName, err)
			}
			_ = enc.Close()

			filesToWrite[fileName] = buf.Bytes()
			report.AddedKeys[fileName] = addedKeys
			report.MigratedFiles = append(report.MigratedFiles, fileName)
		}
	}

	if len(filesToWrite) == 0 {
		return nil, nil
	}

	// 3. 安全备份与原子写回
	snapshotDir, err := configsnapshot.SnapshotUserConfig(configDir, time.Now())
	if err != nil {
		return nil, fmt.Errorf("配置迁移前创建快照失败：%w", err)
	}
	report.BackupDir = snapshotDir

	// 写入修改
	for fileName, content := range filesToWrite {
		targetPath := filepath.Join(configDir, fileName)
		if err := os.WriteFile(targetPath, content, 0o644); err != nil {
			_ = rollbackSnapshot(snapshotDir, configDir, filesToWrite)
			return nil, fmt.Errorf("写入迁移配置 %s 失败：%w", targetPath, err)
		}
	}

	// 4. 校验迁移后的整体配置有效性
	if err := loader.ValidateAll(); err != nil {
		// 校验失败，回滚
		_ = rollbackSnapshot(snapshotDir, configDir, filesToWrite)
		return nil, fmt.Errorf("配置迁移后整体校验未通过，已自动回滚：%w", err)
	}

	return report, nil
}

// mergeMappingNodes 递归合并两个 MappingNode：
// 如果 defaultMap 中的键在 userMap 中不存在，则追加该键值对；
// 如果存在且双方的值均为 MappingNode，则递归合并子键；
// 若 userMap 已有该键且非 MappingNode，则原样保留用户的值，绝不覆盖。
func mergeMappingNodes(userMap, defaultMap *yaml.Node, prefix string, addedKeys *[]string) {
	if userMap.Kind != yaml.MappingNode || defaultMap.Kind != yaml.MappingNode {
		return
	}

	userKeyIndices := make(map[string]int)
	for i := 0; i+1 < len(userMap.Content); i += 2 {
		userKeyIndices[userMap.Content[i].Value] = i + 1
	}

	for i := 0; i+1 < len(defaultMap.Content); i += 2 {
		defKeyNode := defaultMap.Content[i]
		defValNode := defaultMap.Content[i+1]
		keyName := defKeyNode.Value

		fullPath := keyName
		if prefix != "" {
			fullPath = prefix + "." + keyName
		}

		userValIdx, exists := userKeyIndices[keyName]
		if !exists {
			// 用户配置缺失该项：完整复制节点（保留注释）
			newKeyNode := cloneYamlNode(defKeyNode)
			newValNode := cloneYamlNode(defValNode)
			userMap.Content = append(userMap.Content, newKeyNode, newValNode)
			*addedKeys = append(*addedKeys, fullPath)
		} else {
			// 用户已有该项：若都是映射，递归深入
			userValNode := userMap.Content[userValIdx]
			if userValNode.Kind == yaml.MappingNode && defValNode.Kind == yaml.MappingNode {
				mergeMappingNodes(userValNode, defValNode, fullPath, addedKeys)
			}
		}
	}
}

// cloneYamlNode 深拷贝 yaml.Node 及其子节点与注释
func cloneYamlNode(node *yaml.Node) *yaml.Node {
	if node == nil {
		return nil
	}
	clone := *node
	if len(node.Content) > 0 {
		clone.Content = make([]*yaml.Node, len(node.Content))
		for i, child := range node.Content {
			clone.Content[i] = cloneYamlNode(child)
		}
	}
	return &clone
}

// upgradeMedicalInsuranceCodeField 定向升级老版本 consolidation_mapping.yaml：
// 当用户的 target_dataset.fields.Medical Insurance Code.source.field 仍为旧的单元素
// ["medical_insurance_code"]，且默认配置已升级为 ["medical_insurance_code", "serial_number"] 时，
// 自动将其升级为与默认配置一致（保留用户其他自定义设置）。
func upgradeMedicalInsuranceCodeField(userRoot, defRoot *yaml.Node, changedKeys *[]string) {
	path := []string{"target_dataset", "fields", "Medical Insurance Code", "source"}
	userSource := findMappingPath(userRoot, path...)
	defSource := findMappingPath(defRoot, path...)
	if userSource == nil || defSource == nil {
		return
	}
	userFieldIdx := findMappingKeyValueIndex(userSource, "field")
	defFieldIdx := findMappingKeyValueIndex(defSource, "field")
	if userFieldIdx < 0 || defFieldIdx < 0 {
		return
	}
	userField := userSource.Content[userFieldIdx]
	defField := defSource.Content[defFieldIdx]
	if !isSingleScalarSequence(userField, "medical_insurance_code") {
		return
	}
	if !isTwoScalarSequence(defField, "medical_insurance_code", "serial_number") {
		return
	}
	userSource.Content[userFieldIdx] = cloneYamlNode(defField)
	*changedKeys = append(*changedKeys, "target_dataset.fields.Medical Insurance Code.source.field")
}

func findMappingPath(root *yaml.Node, keys ...string) *yaml.Node {
	curr := root
	for _, key := range keys {
		idx := findMappingKeyValueIndex(curr, key)
		if idx < 0 {
			return nil
		}
		curr = curr.Content[idx]
	}
	return curr
}

func findMappingKeyValueIndex(node *yaml.Node, key string) int {
	if node == nil || node.Kind != yaml.MappingNode {
		return -1
	}
	for i := 0; i+1 < len(node.Content); i += 2 {
		if node.Content[i].Value == key {
			return i + 1
		}
	}
	return -1
}

func isSingleScalarSequence(node *yaml.Node, first string) bool {
	return node != nil &&
		node.Kind == yaml.SequenceNode &&
		len(node.Content) == 1 &&
		node.Content[0].Kind == yaml.ScalarNode &&
		node.Content[0].Value == first
}

func isTwoScalarSequence(node *yaml.Node, first, second string) bool {
	return node != nil &&
		node.Kind == yaml.SequenceNode &&
		len(node.Content) == 2 &&
		node.Content[0].Kind == yaml.ScalarNode &&
		node.Content[0].Value == first &&
		node.Content[1].Kind == yaml.ScalarNode &&
		node.Content[1].Value == second
}

// rollbackSnapshot 从快照还原被修改的文件
func rollbackSnapshot(snapshotDir, configDir string, modifiedFiles map[string][]byte) error {
	if snapshotDir == "" {
		return nil
	}
	for fileName := range modifiedFiles {
		backupFile := filepath.Join(snapshotDir, fileName)
		if content, err := os.ReadFile(backupFile); err == nil {
			_ = os.WriteFile(filepath.Join(configDir, fileName), content, 0o644)
		}
	}
	return nil
}
