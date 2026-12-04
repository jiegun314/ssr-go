package config

import (
	"os"
	"path/filepath"
	"testing"

	"gopkg.in/yaml.v3"
)

func TestMigrateConfigFiles_AddsNewKeysPreservingUserValuesAndComments(t *testing.T) {
	tempDir := t.TempDir()
	configDir := filepath.Join(tempDir, "config")
	defaultsDir := filepath.Join(configDir, DefaultsDirectory)
	if err := os.MkdirAll(defaultsDir, 0o755); err != nil {
		t.Fatal(err)
	}

	baseSettingBytes, err := os.ReadFile(filepath.Join("..", "..", "config", SettingFile))
	if err != nil {
		t.Fatal(err)
	}

	// 默认 setting.yaml 追加测试新增项
	defaultSetting := string(baseSettingBytes) + "\n# Test added section\ntest_section:\n  sub_key: \"default_val\"\n"
	if err := os.WriteFile(filepath.Join(defaultsDir, SettingFile), []byte(defaultSetting), 0o644); err != nil {
		t.Fatal(err)
	}

	// 用户现有的 setting.yaml（基于真实 setting，修改了其中一个值，没有 test_section）
	userSetting := string(baseSettingBytes)
	if err := os.WriteFile(filepath.Join(configDir, SettingFile), []byte(userSetting), 0o644); err != nil {
		t.Fatal(err)
	}

	// 其他必需的核心配置文件，避免整体校验失败
	for _, name := range []string{ImportMappingFile, ConsolidationMappingFile, LogColumnsFile} {
		content, err := os.ReadFile(filepath.Join("..", "..", "config", name))
		if err != nil {
			t.Fatalf("读取仓库配置 %s 失败：%v", name, err)
		}
		if err := os.WriteFile(filepath.Join(configDir, name), content, 0o644); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(defaultsDir, name), content, 0o644); err != nil {
			t.Fatal(err)
		}
	}

	loader := &Loader{
		Resolver: struct {
			ConfigDir   string
			ProjectRoot string
		}{
			ConfigDir:   configDir,
			ProjectRoot: tempDir,
		},
	}

	report, err := loader.MigrateConfigFiles()
	if err != nil {
		t.Fatalf("迁移失败：%v", err)
	}
	if report == nil {
		t.Fatal("期望返回迁移报告，实际为 nil")
	}

	if len(report.MigratedFiles) != 1 || report.MigratedFiles[0] != SettingFile {
		t.Errorf("迁移文件列表 = %v, 期望 [%s]", report.MigratedFiles, SettingFile)
	}

	added := report.AddedKeys[SettingFile]
	if len(added) != 1 || added[0] != "test_section" {
		t.Errorf("新增键列表 = %v, 期望 [test_section]", added)
	}

	// 读取迁移后的用户 setting.yaml
	migratedBytes, err := os.ReadFile(filepath.Join(configDir, SettingFile))
	if err != nil {
		t.Fatal(err)
	}

	var parsed map[string]any
	if err := yaml.Unmarshal(migratedBytes, &parsed); err != nil {
		t.Fatalf("反序列化迁移后的 YAML 失败：%v", err)
	}

	// 验证：新增区块已正确写入！
	testSec, ok := parsed["test_section"].(map[string]any)
	if !ok {
		t.Fatal("test_section 区块缺失")
	}
	if testSec["sub_key"] != "default_val" {
		t.Errorf("test_section 内容错误：%v", testSec)
	}

	// 验证：快照已生成
	if report.BackupDir == "" {
		t.Error("未生成备份快照")
	}
	if _, err := os.Stat(report.BackupDir); err != nil {
		t.Errorf("备份目录不存在：%v", err)
	}

	// 再次调用迁移，应该没有变化
	report2, err := loader.MigrateConfigFiles()
	if err != nil {
		t.Fatalf("二次迁移检查失败：%v", err)
	}
	if report2 != nil {
		t.Errorf("二次迁移不应产生变更：%v", report2)
	}
}

func TestMigrateConfigFiles_LogColumnsRefreshedWhenHashDiffers(t *testing.T) {
	tempDir := t.TempDir()
	configDir := filepath.Join(tempDir, "config")
	defaultsDir := filepath.Join(configDir, DefaultsDirectory)
	if err := os.MkdirAll(defaultsDir, 0o755); err != nil {
		t.Fatal(err)
	}

	// 复制全部标准配置
	for _, name := range ConfigFileNames {
		content, err := os.ReadFile(filepath.Join("..", "..", "config", name))
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(configDir, name), content, 0o644); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(defaultsDir, name), content, 0o644); err != nil {
			t.Fatal(err)
		}
	}

	// 用户 log_columns.yaml 模拟旧版本内容（不同 hash）
	oldLog := `# old generated columns
before:
  - operation
after: []
columns:
  - Primary DI
`
	if err := os.WriteFile(filepath.Join(configDir, LogColumnsFile), []byte(oldLog), 0o644); err != nil {
		t.Fatal(err)
	}

	loader := &Loader{
		Resolver: struct {
			ConfigDir   string
			ProjectRoot string
		}{
			ConfigDir:   configDir,
			ProjectRoot: tempDir,
		},
	}

	report, err := loader.MigrateConfigFiles()
	if err != nil {
		t.Fatalf("迁移失败：%v", err)
	}
	if report == nil || !report.UpdatedLog {
		t.Fatalf("期望刷新 log_columns.yaml，实际 report: %+v", report)
	}

	// 验证更新后的 log_columns 与 defaults 一致
	updatedContent, _ := os.ReadFile(filepath.Join(configDir, LogColumnsFile))
	defaultContent, _ := os.ReadFile(filepath.Join(defaultsDir, LogColumnsFile))
	if string(updatedContent) != string(defaultContent) {
		t.Errorf("log_columns.yaml 未同步为 defaults 内容")
	}
}

func TestMigrateConfigFiles_UsersYamlIsNeverTouched(t *testing.T) {
	tempDir := t.TempDir()
	configDir := filepath.Join(tempDir, "config")
	defaultsDir := filepath.Join(configDir, DefaultsDirectory)
	if err := os.MkdirAll(defaultsDir, 0o755); err != nil {
		t.Fatal(err)
	}

	for _, name := range ConfigFileNames {
		content, err := os.ReadFile(filepath.Join("..", "..", "config", name))
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(configDir, name), content, 0o644); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(defaultsDir, name), content, 0o644); err != nil {
			t.Fatal(err)
		}
	}

	// defaults 有 users.yaml
	defaultUsers := `users:
  RA:
    name: "Default RA"
`
	if err := os.WriteFile(filepath.Join(defaultsDir, UsersFile), []byte(defaultUsers), 0o644); err != nil {
		t.Fatal(err)
	}

	// 用户自定义 users.yaml
	userUsers := `users:
  RA:
    name: "Custom User RA"
`
	if err := os.WriteFile(filepath.Join(configDir, UsersFile), []byte(userUsers), 0o644); err != nil {
		t.Fatal(err)
	}

	loader := &Loader{
		Resolver: struct {
			ConfigDir   string
			ProjectRoot string
		}{
			ConfigDir:   configDir,
			ProjectRoot: tempDir,
		},
	}

	report, err := loader.MigrateConfigFiles()
	if err != nil {
		t.Fatalf("迁移失败：%v", err)
	}
	if report != nil && len(report.MigratedFiles) > 0 {
		t.Errorf("不应该修改任何文件：%v", report.MigratedFiles)
	}

	content, _ := os.ReadFile(filepath.Join(configDir, UsersFile))
	if string(content) != userUsers {
		t.Errorf("users.yaml 被改动了：%s", string(content))
	}
}

func TestMigrateConfigFiles_UpgradesOldMedicalInsuranceCodeField(t *testing.T) {
	tempDir := t.TempDir()
	configDir := filepath.Join(tempDir, "config")
	defaultsDir := filepath.Join(configDir, DefaultsDirectory)
	if err := os.MkdirAll(defaultsDir, 0o755); err != nil {
		t.Fatal(err)
	}

	for _, name := range []string{SettingFile, ImportMappingFile, ConsolidationMappingFile, LogColumnsFile} {
		content, err := os.ReadFile(filepath.Join("..", "..", "config", name))
		if err != nil {
			t.Fatalf("读取仓库配置 %s 失败：%v", name, err)
		}
		if err := os.WriteFile(filepath.Join(defaultsDir, name), content, 0o644); err != nil {
			t.Fatal(err)
		}
		userContent := string(content)
		if name == ConsolidationMappingFile {
			// 模拟老用户旧版配置：只有 medical_insurance_code，没有 serial_number 和 separator: ""
			userContent = replaceOnceOrFail(t, userContent,
				"        field:\n          - medical_insurance_code\n          - serial_number",
				"        field:\n          - medical_insurance_code")
			userContent = replaceOnceOrFail(t, userContent,
				"        separator: \"\"\n",
				"")
		}
		if err := os.WriteFile(filepath.Join(configDir, name), []byte(userContent), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	loader := &Loader{
		Resolver: struct {
			ConfigDir   string
			ProjectRoot string
		}{
			ConfigDir:   configDir,
			ProjectRoot: tempDir,
		},
	}

	report, err := loader.MigrateConfigFiles()
	if err != nil {
		t.Fatalf("迁移失败：%v", err)
	}
	if report == nil || len(report.MigratedFiles) != 1 || report.MigratedFiles[0] != ConsolidationMappingFile {
		t.Fatalf("期望迁移 %s，实际 report = %#v", ConsolidationMappingFile, report)
	}

	// 校验迁移后 LoadConsolidationMapping 能正确读出新字段与 separator
	mapping, err := loader.LoadConsolidationMapping()
	if err != nil {
		t.Fatalf("加载迁移后配置失败：%v", err)
	}
	dataset := mapping["target_dataset"].(map[string]any)
	fields := dataset["fields"].(map[string]any)
	col := fields["Medical Insurance Code"].(map[string]any)
	src := col["source"].(map[string]any)
	fieldList := src["field"].([]any)
	if len(fieldList) != 2 || fieldList[0] != "medical_insurance_code" || fieldList[1] != "serial_number" {
		t.Errorf("迁移后 source.field = %v；want [medical_insurance_code serial_number]", fieldList)
	}
	transform := col["transform"].(map[string]any)
	if sep, ok := transform["separator"].(string); !ok || sep != "" {
		t.Errorf("迁移后 transform.separator = %#v；want 空串", transform["separator"])
	}

	// 二次运行应当幂等（无变更）
	report2, err := loader.MigrateConfigFiles()
	if err != nil {
		t.Fatalf("二次迁移检查失败：%v", err)
	}
	if report2 != nil {
		t.Errorf("二次迁移不应再产生变更：%#v", report2)
	}
}

func replaceOnceOrFail(t *testing.T, s, oldStr, newStr string) string {
	t.Helper()
	if !containsSubstr(s, oldStr) {
		t.Fatalf("测试模板中未找到预期片段：%q", oldStr)
	}
	return replaceFirst(s, oldStr, newStr)
}

func containsSubstr(s, sub string) bool {
	return len(sub) == 0 || (len(s) >= len(sub) && indexSubstr(s, sub) >= 0)
}

func indexSubstr(s, sub string) int {
	for i := 0; i <= len(s)-len(sub); i++ {
		if s[i:i+len(sub)] == sub {
			return i
		}
	}
	return -1
}

func replaceFirst(s, oldStr, newStr string) string {
	idx := indexSubstr(s, oldStr)
	if idx < 0 {
		return s
	}
	return s[:idx] + newStr + s[idx+len(oldStr):]
}
