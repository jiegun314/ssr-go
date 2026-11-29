//go:build !darwin && !windows

package updater

import "fmt"

func ApplyPlatformUpdate(extractedDir, appBaseDir string) error {
	return fmt.Errorf("当前操作系统不支持自动更新自替换")
}
