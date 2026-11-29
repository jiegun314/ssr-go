//go:build windows

package updater

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
)

// ApplyPlatformUpdate 替换 Windows 上的可执行文件与资源，并重启应用。
func ApplyPlatformUpdate(extractedDir, appBaseDir string) error {
	// 1. 更新 config/defaults/
	srcDefaults := filepath.Join(extractedDir, "config", "defaults")
	dstDefaults := filepath.Join(appBaseDir, "config", "defaults")
	if info, err := os.Stat(srcDefaults); err == nil && info.IsDir() {
		if err := os.MkdirAll(dstDefaults, 0o755); err != nil {
			return fmt.Errorf("创建默认配置目录失败：%w", err)
		}
		if err := CopyTree(srcDefaults, dstDefaults); err != nil {
			return fmt.Errorf("更新默认配置失败：%w", err)
		}
	}

	// 2. 更新 data/template/
	srcTemplate := filepath.Join(extractedDir, "data", "template")
	dstTemplate := filepath.Join(appBaseDir, "data", "template")
	if info, err := os.Stat(srcTemplate); err == nil && info.IsDir() {
		if err := os.MkdirAll(dstTemplate, 0o755); err != nil {
			return fmt.Errorf("创建模板目录失败：%w", err)
		}
		if err := CopyTree(srcTemplate, dstTemplate); err != nil {
			return fmt.Errorf("更新模板失败：%w", err)
		}
	}

	// 3. 更新 VERSION 文件
	srcVersion := filepath.Join(extractedDir, "VERSION")
	if data, err := os.ReadFile(srcVersion); err == nil {
		_ = os.WriteFile(filepath.Join(appBaseDir, "VERSION"), data, 0o644)
	}

	// 4. 重命名当前正在运行的 ssr.exe 与 ssr-core.exe 为 .old
	for _, exeName := range []string{"ssr.exe", "ssr-core.exe"} {
		dstExe := filepath.Join(appBaseDir, exeName)
		srcExe := filepath.Join(extractedDir, exeName)
		oldExe := filepath.Join(appBaseDir, exeName+".old")

		if _, err := os.Stat(srcExe); err == nil {
			_ = os.Remove(oldExe)
			if _, err := os.Stat(dstExe); err == nil {
				if err := os.Rename(dstExe, oldExe); err != nil {
					return fmt.Errorf("重命名原程序 %s 失败：%w", exeName, err)
				}
			}
			if err := CopyTree(srcExe, dstExe); err != nil {
				// 尝试还原
				_ = os.Rename(oldExe, dstExe)
				return fmt.Errorf("复制新程序 %s 失败：%w", exeName, err)
			}
		}
	}

	// 5. 启动新版本
	newAppExe := filepath.Join(appBaseDir, "ssr.exe")
	cmd := exec.Command(newAppExe)
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("启动新版本失败：%w", err)
	}

	os.Exit(0)
	return nil
}
