package updater

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"path"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"
)

type githubRelease struct {
	TagName     string `json:"tag_name"`
	Name        string `json:"name"`
	Body        string `json:"body"`
	PublishedAt string `json:"published_at"`
	Draft       bool   `json:"draft"`
	Prerelease  bool   `json:"prerelease"`
	Assets      []struct {
		Name               string `json:"name"`
		Size               int64  `json:"size"`
		BrowserDownloadURL string `json:"browser_download_url"`
	} `json:"assets"`
}

var (
	versionDigitsPattern = regexp.MustCompile(`(\d+)\.(\d+)(?:\.(\d+))?`)
	assetHrefPattern     = regexp.MustCompile(`href="([^"]*/releases/download/[^"]+)"`)
)

// CheckUpdate 查询指定仓库（默认 "jiegun314/ssr-go"）的最新发布版本。
// 具备三重高可用回退机制：
// 1. GitHub REST API（带详细 release notes 与元数据）
// 2. GitHub Web Redirect 通道（无 60次/小时 IP 限制）
// 3. ghproxy 镜像代理通道（国内网络无代理直连）
func CheckUpdate(currentVersion, repo string) (*ReleaseInfo, error) {
	if repo == "" {
		repo = "jiegun314/ssr-go"
	}

	client := &http.Client{Timeout: 10 * time.Second}

	// 1. 优先尝试 GitHub REST API
	apiURL := fmt.Sprintf("https://api.github.com/repos/%s/releases/latest", repo)
	release, err := fetchReleaseFromAPI(client, apiURL)
	if err == nil && release != nil && release.TagName != "" {
		return buildReleaseInfo(release, currentVersion), nil
	}

	// 2. 若 API 遇到限流（403）或网络不通，回退到无频控限制的 Web Redirect 网页通道
	release, errWeb := fetchReleaseFromWeb(client, repo, "")
	if errWeb == nil && release != nil && release.TagName != "" {
		return buildReleaseInfo(release, currentVersion), nil
	}

	// 3. 再次尝试通过国内镜像加速代理（ghproxy.net）访问 Web 通道
	release, errMirror := fetchReleaseFromWeb(client, repo, "https://ghproxy.net/")
	if errMirror == nil && release != nil && release.TagName != "" {
		return buildReleaseInfo(release, currentVersion), nil
	}

	return nil, fmt.Errorf("检查更新失败：%v (网页通道：%v, 镜像通道：%v)", err, errWeb, errMirror)
}

func fetchReleaseFromAPI(client *http.Client, url string) (*githubRelease, error) {
	req, err := http.NewRequestWithContext(context.Background(), http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "SingleSourceReady-Updater")
	req.Header.Set("Accept", "application/vnd.github.v3+json")

	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		return nil, fmt.Errorf("HTTP %d: %s", resp.StatusCode, string(body))
	}

	var rel githubRelease
	if err := json.NewDecoder(resp.Body).Decode(&rel); err != nil {
		return nil, err
	}
	return &rel, nil
}

// fetchReleaseFromWeb 通过 GitHub 的 Web 跳转与 expanded_assets 获取最新版本，不受 API 60次/小时的限制。
func fetchReleaseFromWeb(client *http.Client, repo, proxyPrefix string) (*githubRelease, error) {
	noRedirectClient := &http.Client{
		Timeout: 10 * time.Second,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}

	targetURL := fmt.Sprintf("https://github.com/%s/releases/latest", repo)
	if proxyPrefix != "" {
		targetURL = proxyPrefix + targetURL
	}

	req, err := http.NewRequestWithContext(context.Background(), http.MethodGet, targetURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (SingleSourceReady-Updater)")

	resp, err := noRedirectClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	loc := resp.Header.Get("Location")
	if loc == "" {
		if resp.Request != nil && resp.Request.URL != nil {
			loc = resp.Request.URL.String()
		}
	}

	tag := path.Base(loc)
	if tag == "" || tag == "latest" || tag == "releases" || tag == "." {
		return nil, fmt.Errorf("未能从重定向地址解析最新标签: %s", loc)
	}

	// 请求该版本的 expanded_assets 获取资产下载链接
	assetsURL := fmt.Sprintf("https://github.com/%s/releases/expanded_assets/%s", repo, tag)
	if proxyPrefix != "" {
		assetsURL = proxyPrefix + assetsURL
	}

	reqAssets, err := http.NewRequestWithContext(context.Background(), http.MethodGet, assetsURL, nil)
	if err != nil {
		return nil, err
	}
	reqAssets.Header.Set("User-Agent", "Mozilla/5.0 (SingleSourceReady-Updater)")

	respAssets, err := client.Do(reqAssets)
	if err != nil {
		return nil, err
	}
	defer respAssets.Body.Close()

	bodyBytes, err := io.ReadAll(io.LimitReader(respAssets.Body, 512*1024))
	if err != nil {
		return nil, err
	}

	rel := &githubRelease{
		TagName: tag,
		Name:    tag,
	}

	matches := assetHrefPattern.FindAllStringSubmatch(string(bodyBytes), -1)
	for _, match := range matches {
		if len(match) < 2 {
			continue
		}
		rawHref := match[1]
		assetName := path.Base(rawHref)
		fullDownloadURL := rawHref
		if strings.HasPrefix(rawHref, "/") {
			fullDownloadURL = "https://github.com" + rawHref
		}
		rel.Assets = append(rel.Assets, struct {
			Name               string `json:"name"`
			Size               int64  `json:"size"`
			BrowserDownloadURL string `json:"browser_download_url"`
		}{
			Name:               assetName,
			BrowserDownloadURL: fullDownloadURL,
		})
	}

	return rel, nil
}

func buildReleaseInfo(release *githubRelease, currentVersion string) *ReleaseInfo {
	remoteVer := NormalizeVersion(release.TagName)
	localVer := NormalizeVersion(currentVersion)
	isNewer := CompareVersions(remoteVer, localVer) > 0

	var matchedAssetURL string
	var matchedAssetName string
	var matchedAssetSize int64

	osKeyword := "macos"
	if runtime.GOOS == "windows" {
		osKeyword = "windows"
	}

	for _, asset := range release.Assets {
		lower := strings.ToLower(asset.Name)
		if strings.HasSuffix(lower, ".zip") {
			if strings.Contains(lower, osKeyword) || (runtime.GOOS == "darwin" && strings.Contains(lower, "darwin")) {
				matchedAssetURL = asset.BrowserDownloadURL
				matchedAssetName = asset.Name
				matchedAssetSize = asset.Size
				break
			}
		}
	}

	return &ReleaseInfo{
		Version:        remoteVer,
		TagName:        release.TagName,
		ReleaseNotes:   release.Body,
		PublishedAt:    release.PublishedAt,
		AssetURL:       matchedAssetURL,
		AssetName:      matchedAssetName,
		AssetSize:      matchedAssetSize,
		IsNewer:        isNewer,
		CurrentVersion: localVer,
	}
}

// NormalizeVersion 清理版本号前后的 "v"、"版本 "、"+dirty"、元数据，统一提取为 "X.Y" 或 "X.Y.Z"。
func NormalizeVersion(v string) string {
	match := versionDigitsPattern.FindString(v)
	if match != "" {
		return match
	}
	v = strings.TrimSpace(v)
	v = strings.TrimPrefix(v, "v")
	v = strings.TrimPrefix(v, "V")
	// 截断 + 或 - 之后的元数据
	if idx := strings.IndexAny(v, "+-"); idx != -1 {
		v = v[:idx]
	}
	return v
}

// CompareVersions 比较两个版本号。返回 1 表示 v1 > v2，-1 表示 v1 < v2，0 表示相等。
func CompareVersions(v1, v2 string) int {
	nums1 := parseVersionNumbers(v1)
	nums2 := parseVersionNumbers(v2)

	for i := 0; i < 3; i++ {
		if nums1[i] > nums2[i] {
			return 1
		}
		if nums1[i] < nums2[i] {
			return -1
		}
	}
	return 0
}

func parseVersionNumbers(v string) [3]int {
	match := versionDigitsPattern.FindStringSubmatch(strings.TrimSpace(v))
	var res [3]int
	if match == nil {
		return res
	}
	for i := 1; i <= 3 && i < len(match); i++ {
		if match[i] != "" {
			num, _ := strconv.Atoi(match[i])
			res[i-1] = num
		}
	}
	return res
}
