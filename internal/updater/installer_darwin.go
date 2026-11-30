//go:build darwin

package updater

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
)

// ApplyPlatformUpdate 替换 macOS 上的 SingleSourceReady.app 及共享资源，并重启应用。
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

	// 4. 更新 ssr-core
	srcCore := filepath.Join(extractedDir, "ssr-core")
	if _, err := os.Stat(srcCore); err == nil {
		dstCore := filepath.Join(appBaseDir, "ssr-core")
		_ = os.Remove(dstCore)
		_ = CopyTree(srcCore, dstCore)
		_ = os.Chmod(dstCore, 0o755)
	}

	// 5. 替换 SingleSourceReady.app
	srcApp := filepath.Join(extractedDir, "SingleSourceReady.app")
	dstApp := filepath.Join(appBaseDir, "SingleSourceReady.app")

	if _, err := os.Stat(srcApp); err != nil {
		return fmt.Errorf("更新包中未包含 SingleSourceReady.app：%w", err)
	}

	oldApp := filepath.Join(appBaseDir, "SingleSourceReady.app.old")
	_ = os.RemoveAll(oldApp)

	if err := os.Rename(dstApp, oldApp); err != nil {
		if errCopy := CopyTree(dstApp, oldApp); errCopy != nil {
			return fmt.Errorf("备份原应用包失败：%w", err)
		}
		_ = os.RemoveAll(dstApp)
	}

	if err := os.Rename(srcApp, dstApp); err != nil {
		if errCopy := CopyTree(srcApp, dstApp); errCopy != nil {
			// 恢复旧版本
			_ = os.Rename(oldApp, dstApp)
			return fmt.Errorf("安装新应用包失败：%w (复制回退错误: %v)", err, errCopy)
		}
		_ = os.RemoveAll(srcApp)
	}

	_ = os.RemoveAll(oldApp)

	// 6. 重启应用并退出当前进程
	cmd := exec.Command("open", "-n", dstApp)
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("启动新版本失败：%w", err)
	}

	os.Exit(0)
	return nil
}
