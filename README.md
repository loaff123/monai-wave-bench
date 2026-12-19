# Wave tank

[**Open the interactive tank**](https://loaff123.github.io/monai-wave-bench/) · [简体中文](#简体中文) · [Mobile screenshot](docs/mobile.png) · [Aligned records](site/aligned.csv)

At gauge 7 the first clear crest arrived at **17.00 s** in both the simulation and the lab. The model put it **2.56 mm too high**. Press **Reveal the measurement** to see the timing match and the height error together.

![Angled wave tank at 17.00 s. The cyan model peaks at 41.51 mm and the dashed orange measurement at 38.95 mm.](docs/desktop.png)

I built a double-precision 2D shallow-water solver and a Canvas replay of the Monai Valley 1:400 experiment. The measured wave drives the left boundary. The three downstream gauges are held out for comparison. **Change the seabed** raises a single shoal by 45 mm, restarts both simulations on one clock and removes the lab curve. The altered case is a prediction only.

## When does the first crest arrive?

All three predictions use the same 320 × 200 grid. Arrival here means the first clear positive crest after the water draws down. Each error is model minus measurement. RMSE uses all 451 samples per gauge from 0 to 22.50 s. No time alignment, offset subtraction or fitting was applied.

| Gauge | Model time | Lab time | Timing error | Model height | Lab height | Height error | RMSE |
|---|---:|---:|---:|---:|---:|---:|---:|
| G5 | 16.85 s | 16.65 s* | +0.20 s | 16.51 mm | 13.04 mm | +3.47 mm | 4.34 mm |
| G7 | 17.00 s | 17.00 s | 0.00 s | 41.51 mm | 38.95 mm | +2.56 mm | 3.94 mm |
| G9 | 16.90 s | 16.85 s | +0.05 s | 45.31 mm | 45.35 mm | −0.04 mm | 4.47 mm |

\* G5 has a flat laboratory plateau from 16.65 s through the end of its search window at 17.10 s. Treat the selected time as ambiguous. The highest point in the entire record would identify a different event. At G9, crest height agreed within 0.04 mm but the falling limb stayed high, giving the largest overall RMSE. This experiment tests a particular tank at laboratory scale. It cannot establish coastal warning times.

[Scoring rules frozen before the runs](docs/protocol.md) · [Grid and time-step study](results/scores.csv) · [Interpretation and performance](docs/results.md) · [Numerical methods and tests](solver/README.md)

## Explore the replay

- Choose a gauge on the tank or with **5**, **7** or **9**. Click **First crest** to pause at its predicted peak. The three small readings follow the original model. The main plot adds the comparison series.
- Click a point on the tank to pause and sample depth. Use **Overhead** for shoreline position or **Section** for the nearest sampled row through the gauge. Click the plot to seek. **Space** plays or pauses, **← / →** steps 0.05 s, **R** resets. Switching language keeps the current experiment.
- The site replays two cached simulations using Canvas 2D and native gzip decompression. It has no WebGPU, account or server-side computation requirement. The reduced 160 × 100 field frames update at 10 Hz. Graphs and peaks come from 20 Hz gauge records, independent of the visual height scale.

[See both beds together](docs/desktop-compare.png) · [45-second silent storyboard, scenarios and CV line](docs/demo.md)

## Run and test

For a local preview, use Node 22.19.0. No npm install is required to build or serve the site.

~~~powershell
git clone https://github.com/loaff123/monai-wave-bench.git
cd monai-wave-bench
node tests/check.mjs
node serve.mjs
~~~

Open [the local project path](http://127.0.0.1:4179/monai-wave-bench/). Stop the server with Ctrl+C before running the automated local browser test, which starts its own server.

~~~powershell
npm.cmd ci
node tests/local.mjs
node tests/browser.mjs https://loaff123.github.io/monai-wave-bench/ work/live
~~~

Browser checks use installed Chrome and locked playwright-core 1.56.1. They save viewport screenshots, disable WebGPU, test mouse, touch and keyboard input, check the gauge values, language and reset, and follow both public links in live mode.

### Solve again or change an input

Run from the checkout with PowerShell 7, Python 3.11.9, Node 22.19.0 and GCC 16.1.0 with OpenMP. Put the compiler's bin directory on the current process PATH so both g++ and its runtime libraries are available. The first solve downloads three pinned text files, creates a local Python environment with NumPy 2.4.6 and uses roughly 0.7 GB of scratch space.

~~~powershell
.\rebuild.ps1
.\rebuild.ps1 -RaiseMm 30 -Resume
node serve.mjs
~~~

The first command builds and tests the solver, runs seven cases and audits the exports. The second changes the Gaussian amplitude from 45 to 30 mm and reuses unchanged runs. Values from 0 to 80 mm are accepted. Use `.\rebuild.ps1 -RaiseMm 45 -Resume` to restore the example. Rebuilding updates the generated CSVs, replay packs and `dist/`. Timings depend on hardware and load. Nothing is uploaded by these commands.

For a manual run, follow [the compiler commands](solver/README.md) and run the following in the checkout. The [Pages workflow](.github/workflows/pages.yml) verifies the committed results with Node and publishes only the 15 files explicitly listed in [build.mjs](build.mjs).

~~~powershell
python -m venv .venv
$py = ".\.venv\Scripts\python.exe"
& $py -m pip install -r requirements.txt
& $py -m bench.inputs
& $py -m unittest bench.test_metrics
& $py -m bench.run --raise-mm 45
& $py solver/field_check.py -v
& $py tests/audit.py
node tests/check.mjs
~~~

## Data and reuse

CRIEPI conducted the [experiment described by NOAA](https://nctr.pmel.noaa.gov/benchmark/Laboratory/Laboratory_MonaiValley/). The [ANUGA example](https://anuga.readthedocs.io/en/stable/examples/notebook_tsunami_benchmark.html) identifies the columns, units and positions. The [input audit](docs/inputs.md) includes exact versions, digests and a comparison with the original records. I resampled the positive-up bed, converted the overlapping gauge records from cm to mm, implemented the finite-volume calculation and added the hypothetical shoal. No source videos, reference-project assets or raw input files are bundled.

[ANUGA notice](site/ANUGA-LICENSE.txt) · [Apache 2.0](site/Apache-2.0.txt). Those notices cover upstream material under its own terms. The underlying laboratory records retain their source terms. I have not granted a separate reuse licence for my original code, documentation or screenshots.

---

## 简体中文

[**打开交互式波浪水槽**](https://loaff123.github.io/monai-wave-bench/) · [手机截图](docs/mobile.png) · [对齐后的数据](site/aligned.csv)

7 号测点的首个明显波峰在模拟和实验中都出现在 **17.00 秒**，预测水位高了 **2.56 毫米**。点击「显示实验测量」即可暂停在预测首峰，比较两条曲线。右上角可切换中文，当前时刻和测点保持不变。

我用双精度二维浅水方程求解器复现了日本莫奈谷 1:400 水槽实验。入射波从左侧进入，三个测点均未用于调参。「改变海床」把一处浅滩抬高 45 毫米，两组模拟使用相同的入射波、时钟和色标。改变后的地形没有实验数据，只显示模型预测。

| 测点 | 预测首峰 | 实测首峰 | 预测高度 | 实测高度 | 水位均方根误差 |
|---|---:|---:|---:|---:|---:|
| G5 | 16.85 秒 | 16.65 秒 | 16.51 毫米 | 13.04 毫米 | 4.34 毫米 |
| G7 | 17.00 秒 | 17.00 秒 | 41.51 毫米 | 38.95 毫米 | 3.94 毫米 |
| G9 | 16.90 秒 | 16.85 秒 | 45.31 毫米 | 45.35 毫米 | 4.47 毫米 |

这里以先退水后出现的首个明显正波峰定义到达。G5 实测曲线从 16.65 秒到搜索窗末尾的 17.10 秒均为 13.04 毫米，无法唯一确定峰值时刻。G9 峰值高度接近，峰后回落却偏慢，因此全段误差最大。评分覆盖 0 至 22.50 秒的 451 个采样点，未平移曲线或扣除初始偏差。深度平均模型无法解析破碎波翻卷、气泡和飞溅。结论仅适用于本水槽。

点击水面可暂停并查看局部水深。按 5、7、9 选择测点，空格暂停或播放，左右方向键步进 0.05 秒，R 重置。网页使用 160 × 100、每秒 10 帧的缓存场数据。读数和峰值来自 320 × 200 网格输出的每秒 20 个测点值。

在项目目录按上方命令运行 `node tests/check.mjs` 和 `node serve.mjs` 即可预览。完整复算用 `.\rebuild.ps1`，改为抬高 30 毫米用 `.\rebuild.ps1 -RaiseMm 30 -Resume`。复算需安装上文列出的工具。输入源、单位和坐标见[数据核查](docs/inputs.md)，原始资料沿用上游条款。本项目的原创代码、文档及截图未另行授予复用许可。
