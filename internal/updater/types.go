package updater

// ReleaseInfo 包含 GitHub Release 查询到的最新版本信息与资产。
type ReleaseInfo struct {
	Version        string `json:"version"`         // 如 "3.1.13"
	TagName        string `json:"tag_name"`        // 如 "v3.1.13"
	ReleaseNotes   string `json:"release_notes"`   // GitHub Release body (Markdown)
	PublishedAt    string `json:"published_at"`    // 发布时间 ISO8601
	AssetURL       string `json:"asset_url"`       // 匹配当前操作系统的下载 URL
	AssetName      string `json:"asset_name"`      // 文件名
	AssetSize      int64  `json:"asset_size"`      // 字节数
	IsNewer        bool   `json:"is_newer"`        // 是否比当前运行版本更高
	CurrentVersion string `json:"current_version"` // 当前版本
}

// Progress 描述更新下载与安装的进度状态。
type Progress struct {
	TotalBytes       int64   `json:"total_bytes"`
	DownloadedBytes  int64   `json:"downloaded_bytes"`
	Percentage       float64 `json:"percentage"`
	SpeedBytesPerSec int64   `json:"speed_bytes_per_sec"`
	Status           string  `json:"status"` // "idle" | "checking" | "downloading" | "extracting" | "ready" | "error"
	Error            string  `json:"error,omitempty"`
}
