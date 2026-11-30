package app

import (
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/jiegun314/ssr-go/internal/buildinfo"
	"github.com/jiegun314/ssr-go/internal/paths"
	"github.com/jiegun314/ssr-go/internal/updater"
	wruntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

// CheckUpdate 检查是否有新版本
func (app *App) CheckUpdate() (*updater.ReleaseInfo, error) {
	setting, _ := app.loader.LoadSetting()
	repo := "jiegun314/ssr-go"
	if autoUp, ok := setting["auto_update"].(map[string]any); ok {
		if r, ok := autoUp["repo"].(string); ok && r != "" {
			repo = r
		}
	}
	return updater.CheckUpdate(app.currentAppVersion(), repo)
}

func (app *App) currentAppVersion() string {
	version := ""
	if app.loader != nil {
		if setting, err := app.loader.LoadSetting(); err == nil {
			version = text(setting["APP_VERSION"])
		}
	}
	info := buildinfo.ReadBuildInfo(buildinfo.Options{AppVersion: version})
	return info.Version
}

// StartUpdate 开始下载更新包
func (app *App) StartUpdate(assetURL string) error {
	if assetURL == "" {
		return fmt.Errorf("下载地址为空")
	}

	app.updaterMu.Lock()
	if app.updateProgress.Status == "downloading" {
		app.updaterMu.Unlock()
		return fmt.Errorf("更新正在下载中")
	}
	app.updateProgress = updater.Progress{
		Status: "downloading",
	}
	app.updaterMu.Unlock()

	go func() {
		tempDir, err := os.MkdirTemp("", "ssr-update-*")
		if err != nil {
			app.setUpdateError("创建临时目录失败：" + err.Error())
			return
		}
		zipPath := filepath.Join(tempDir, "update.zip")

		err = updater.DownloadAsset(assetURL, zipPath, func(p updater.Progress) {
			app.updaterMu.Lock()
			app.updateProgress = p
			app.updaterMu.Unlock()
			if app.context != nil {
				wruntime.EventsEmit(app.context, "update-progress", p)
			}
		})

		if err != nil {
			app.setUpdateError(err.Error())
			return
		}

		// 下载完成，解压到 staging 目录
		stagingDir := filepath.Join(tempDir, "staging")
		if err := os.MkdirAll(stagingDir, 0o755); err != nil {
			app.setUpdateError("创建解压目录失败：" + err.Error())
			return
		}
		if err := updater.ExtractZip(zipPath, stagingDir); err != nil {
			app.setUpdateError("解压更新包失败：" + err.Error())
			return
		}

		app.updaterMu.Lock()
		app.updateZipFile = zipPath
		app.updateStaging = stagingDir
		app.updateProgress = updater.Progress{
			Status:     "ready",
			Percentage: 100,
		}
		app.updaterMu.Unlock()

		if app.context != nil {
			wruntime.EventsEmit(app.context, "update-progress", app.updateProgress)
		}
	}()

	return nil
}

// GetUpdateProgress 查询当前更新进度
func (app *App) GetUpdateProgress() updater.Progress {
	app.updaterMu.Lock()
	defer app.updaterMu.Unlock()
	return app.updateProgress
}

// ApplyUpdateAndRestart 执行替换并重启
func (app *App) ApplyUpdateAndRestart() error {
	app.updaterMu.Lock()
	staging := app.updateStaging
	status := app.updateProgress.Status
	app.updaterMu.Unlock()

	if status != "ready" || staging == "" {
		return fmt.Errorf("更新尚未就绪，无法应用")
	}

	appBaseDir := paths.BaseDirectory()
	app.appendLog(LogInfo, "正在应用新版本并重启...")

	return updater.ApplyPlatformUpdate(staging, appBaseDir)
}

func (app *App) setUpdateError(msg string) {
	app.updaterMu.Lock()
	app.updateProgress = updater.Progress{
		Status: "error",
		Error:  msg,
	}
	app.updaterMu.Unlock()
	if app.context != nil {
		wruntime.EventsEmit(app.context, "update-progress", app.updateProgress)
	}
}

func (app *App) startupCheckUpdate() {
	time.Sleep(3 * time.Second)
	if app.loader == nil {
		return
	}
	setting, err := app.loader.LoadSetting()
	if err != nil {
		return
	}
	autoUp, ok := setting["auto_update"].(map[string]any)
	if !ok {
		return
	}
	if enabled, ok := autoUp["enabled"].(bool); ok && !enabled {
		return
	}
	if check, ok := autoUp["check_on_startup"].(bool); ok && !check {
		return
	}

	repo := "jiegun314/ssr-go"
	if r, ok := autoUp["repo"].(string); ok && r != "" {
		repo = r
	}

	info, err := updater.CheckUpdate(app.currentAppVersion(), repo)
	if err == nil && info != nil && info.IsNewer {
		if app.context != nil {
			wruntime.EventsEmit(app.context, "update-available", info)
		}
	}
}
