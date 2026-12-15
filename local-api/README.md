# 本机只读查询 API

供自己的脚本或桌面应用使用。服务启动时只读取一次指定的 JSON 文件，不连接学校、不上传数据。想查询更新后的导出文件，请按 Ctrl+C 停止服务后重新启动。使用网页助手本身无需运行此服务。

## 在 Windows 上试用

在本目录打开 PowerShell，使用 Node.js 22 或 24，无需安装依赖。先用三条虚构记录测试。

```powershell
node .\server.mjs .\example.json
```

保持窗口打开。另开 PowerShell 7.1 或以上版本，执行下面的命令。按提示分别粘贴第一个窗口显示的完整地址和令牌。地址应以 `http://127.0.0.1:` 开头。令牌只填那串字符，不含 `Bearer`。

```powershell
$baseUrl = (Read-Host "本机地址").Trim().TrimEnd("/")
if ($baseUrl -notmatch "^http://127\.0\.0\.1:[0-9]+$") { throw "请检查本机地址" }
$token = (Read-Host "令牌" -MaskInput).Trim()
$headers = @{ Authorization = "Bearer $token" }
$index = Invoke-RestMethod -NoProxy -Headers $headers -Uri "$baseUrl/v1/datasets"
$index.datasets | Format-Table id,label,rowCount,capturedAt

$q = [uri]::EscapeDataString("电路")
$result = Invoke-RestMethod -NoProxy -Headers $headers -Uri "$baseUrl/v1/datasets/schedule?q=$q&limit=20&offset=0"
$result.rows | Format-Table
```

示例应查到「电路分析」和「电路实验」。换用自己的文件时，在第一个窗口按 Ctrl+C，再将下方路径替换为实际导出文件的路径。

```powershell
node .\server.mjs "D:\课程资料\我的教务.json"
```

每次启动都会重新分配端口和令牌。请在第二个窗口重新执行上面的命令，将 `schedule` 换成清单里的 `id`。查询全部行时移除 `q`，按需翻页。

## 接口约定

所有请求均使用 `Authorization: Bearer <令牌>`。服务仅监听 `127.0.0.1`，拒绝跨站请求，不启用 CORS。令牌可读取整个快照，请勿公开令牌、终端截图或个人数据文件。

| 本机请求 | 返回内容 |
| --- | --- |
| `GET /v1/datasets` | `format` 和 `datasets`。每项含 `id`、`label`、`capturedAt`、`columns`、`rowCount` |
| `GET /v1/datasets/{id}` | 该项元数据、匹配总数 `total`、当前 `offset`、`limit` 和本页 `rows` |

第二个接口支持可选参数 `q`（在各列中搜索，忽略大小写和全半角，最长 256 个 UTF-16 码元）、`limit`（1 至 500，默认 100）和 `offset`（从 0 开始，默认 0）。`rowCount` 始终是未筛选的行数。请求参数错误返回 400，令牌无效返回 401，来源或主机不符返回 403，路径或数据集不存在返回 404，方法不支持返回 405。

输入文件采用 UTF-8 编码，结构见 [example.json](./example.json)。`id` 以小写英文字母开头，其余字符可用英文字母、数字和短横线，同一文件内不可重复。服务只返回 `columns` 声明的列，缺失单元格以 `null` 显示。

在本目录执行 `node --test api.test.mjs` 即可运行自动测试。
