package updater

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"os"
	"time"
)

// DownloadAsset 下载更新资产压缩包到指定路径，并通过回调汇报下载进度。
func DownloadAsset(assetURL, destZipPath string, onProgress func(Progress)) error {
	err := downloadStream(assetURL, destZipPath, onProgress)
	if err != nil {
		// 备用镜像通道
		mirrorURL := fmt.Sprintf("https://ghproxy.net/%s", assetURL)
		mirrorErr := downloadStream(mirrorURL, destZipPath, onProgress)
		if mirrorErr != nil {
			return fmt.Errorf("下载更新包失败：%w（镜像下载亦失败：%v）", err, mirrorErr)
		}
	}
	return nil
}

func downloadStream(url, destZipPath string, onProgress func(Progress)) error {
	req, err := http.NewRequestWithContext(context.Background(), http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "SingleSourceReady-Updater")

	client := &http.Client{
		Timeout: 30 * time.Minute, // 允许大文件下载
	}

	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("HTTP %d: %s", resp.StatusCode, resp.Status)
	}

	totalBytes := resp.ContentLength

	out, err := os.Create(destZipPath)
	if err != nil {
		return fmt.Errorf("创建临时更新文件失败：%w", err)
	}
	defer out.Close()

	buf := make([]byte, 32*1024)
	var downloaded int64
	lastReport := time.Now()
	var lastBytes int64
	var speed int64

	for {
		n, readErr := resp.Body.Read(buf)
		if n > 0 {
			if _, writeErr := out.Write(buf[:n]); writeErr != nil {
				return fmt.Errorf("写入更新包失败：%w", writeErr)
			}
			downloaded += int64(n)

			now := time.Now()
			elapsed := now.Sub(lastReport)
			if elapsed >= 200*time.Millisecond || readErr == io.EOF {
				if elapsed.Seconds() > 0 {
					speed = int64(float64(downloaded-lastBytes) / elapsed.Seconds())
				}
				lastBytes = downloaded
				lastReport = now

				var pct float64
				if totalBytes > 0 {
					pct = float64(downloaded) / float64(totalBytes) * 100
					if pct > 100 {
						pct = 100
					}
				}

				if onProgress != nil {
					status := "downloading"
					if readErr == io.EOF {
						status = "ready"
					}
					onProgress(Progress{
						TotalBytes:       totalBytes,
						DownloadedBytes:  downloaded,
						Percentage:       pct,
						SpeedBytesPerSec: speed,
						Status:           status,
					})
				}
			}
		}

		if readErr != nil {
			if readErr == io.EOF {
				break
			}
			return fmt.Errorf("读取更新数据流中断：%w", readErr)
		}
	}

	return out.Sync()
}
