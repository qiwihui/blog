---
title: "Ledger 旧版 Bitcoin App Taproot 弱 Nonce 漏洞溯源与复现"
date: 2026-12-12
updated: 2026-12-12
category: "技术"
tags:
  - "区块链"
  - "Bitcoin"
  - "安全"
  - "密码学"
description: "分析 Ledger Bitcoin App (< 2.6.0) Taproot BIP-340 签名弱 nonce 漏洞的应用层与 SDK 双层根因，给出本地 69 组 LLL 阈值相变实测、低于 50 次签名的恢复边界及用户应对建议。"
---

最近社区披露了 Ledger Bitcoin App 2.6.0 之前版本在 Taproot（`bc1p...`）签名中的弱 nonce 问题。攻击者收集同一 Taproot 地址的大量历史签出记录后，可通过格归约攻击恢复该地址的私钥。

如果你用 Ledger 持有比特币，先看影响边界与处理动作。

- **受影响范围**：使用 Ledger Bitcoin App `2.0.0` 至 `2.5.1` 且配合未修补 Ledger OS，从同一 Taproot 地址（`bc1p...`）多次签出交易的账户。同期受同一底层 RNG 范围转换偏差影响的还有 Kaspa、Qtum、Acre、Babylon Vault、Core、Hashi、Solar。
- **未受影响范围**：只收款从未签出的 Taproot 地址；Native SegWit（`bc1q...`）、Nested SegWit 与 Legacy 地址（ECDSA 路径使用确定性 RFC 6979）；硬件物理 TRNG 与 24 词 BIP-39 助记词本身。
- **需要做什么**：将设备 OS 升级至已修补版本（Stax `1.11.2`、Flex 与 Nano S+ `1.7.2`、Nano X `2.8.2`、Nano Gen5 `1.2.2`），将 Bitcoin App 升级至 `2.6.0` 或更高版本，随后把曾在旧版签出过的 Taproot 地址内剩余 BTC 及 Ordinals、Runes 资产迁移至全新地址。

下面拆解该漏洞的开源源码根因、闭源固件边界、本地格攻击复现结果，以及“50 次签名是否为安全底线”的实测结论。

## 为什么会出问题：应用层与 SDK 的双重失守

比特币 Taproot 地址（`bc1p...`，Witness v1）在 Key-path 花费中使用 BIP-340 Schnorr 签名。对偶 $y$ 公钥 $Q$ 对应的 tweaked 私钥 $d \in [1, n-1]$ 与 32 字节消息摘要 $m$，签名方生成临时随机数 $k_0 \in [1, n-1]$，计算 $R = k_0 \cdot G$。若 $R_y$ 为奇数则取 $k = n - k_0$，否则取 $k = k_0$，保证 $R$ 具有偶 $y$ 坐标。挑战值与签名标量定义为下式。

$$e = H_{\text{BIP0340/challenge}}(R_x \parallel Q_x \parallel m) \bmod n, \quad s = (k + e \cdot d) \bmod n$$

BIP-340 标准专门设计了合成 nonce 机制，把私钥 $d$、辅助随机数 `aux_rand`、公钥 $Q_x$ 与消息 $m$ 一起做 Tagged Hash 生成 $k$。即使硬件随机数发生器出现统计偏差，甚至彻底退化为全零，只要消息或私钥不同，派生出的 $k$ 依然保持 256 bit 均匀分布。

问题出在开源代码中两层逻辑的叠加。

1. **应用层误用 `CX_RND_TRNG`**。核验 `LedgerHQ/app-bitcoin` 仓库 `src/handler/sign_psbt/sign_input.c` 的 `sign_sighash_schnorr_and_yield` 函数可以看到，`2.0.0` 至 `2.5.1` 版本调用签名接口时传入了 `CX_ECSCHNORR_BIP0340 | CX_RND_TRNG`。
2. **SDK 静默丢弃 BIP-340 合成 nonce**。核验 `LedgerHQ/ledger-secure-sdk` 的 `lib_cxng/src/cx_ecschnorr.c`，第 91 至 128 行确实按 BIP-340 规范算出了合成 nonce 并写入 `sig`。但随后在第 137 至 148 行的 `switch (mode & CX_MASK_RND)` 分支里，一旦命中 `CX_RND_TRNG`，第 147 行直接执行 `CX_CHECK(cx_bn_rng(bn_k, bn_n))`，把前面刚算好的合成 nonce 原地覆盖掉。

2026 年 10 月 19 日合并的 `LedgerHQ/app-bitcoin` PR #574（commit `e2efbae98a16e34cc8614f935e075a1622b5ea10`，随 11 月 12 日的 Bitcoin App `2.6.0` 发布）修复了这一调用，并补充了签后验签。

```diff
+        if (cx_get_random_bytes(sig, 32) != CX_OK) {
+            error = true;
+            break;
+        }
+
         err = cx_ecschnorr_sign_no_throw(&private_key,
-                                         CX_ECSCHNORR_BIP0340 | CX_RND_TRNG,
+                                         CX_ECSCHNORR_BIP0340 | CX_RND_PROVIDED,
                                          CX_SHA256,
                                          sighash,
                                          32,
                                          sig,
                                          &sig_len);
```

随后在 12 月 11 日，`LedgerHQ/ledger-secure-sdk` 提交 PR #1755，在 `cx_ecschnorr_sign_no_throw` 入口直接拦截非 `CX_RND_PROVIDED` 的 BIP-340 调用并返回 `CX_INVALID_PARAMETER`。

## 闭源固件的盲区与可验证边界

被 `CX_RND_TRNG` 调用的 `cx_bn_rng` 运行在安全元件闭源 BOLOS 固件内。开源模拟器 Speculos 在 `src/bolos/cx_mpi.c` 中用 OpenSSL `BN_rand_range` 模拟 `cx_mpi_rng`，因此 Speculos 无法复现硬件偏差。

根据 Ledger 官方公告与安全研究者（Robert Clarke、Banteg、Alex Hanley、余弦）披露，物理安全元件 TRNG 与助记词生成未受影响，缺陷位于 OS/SDK 将随机输出转换到目标标量区间时产生的分布偏差。截至目前，闭源 `cx_bn_rng` 的精确偏差掩码尚未公开，本文的本地复现基于“已核验的 `CX_RND_TRNG` 覆盖路径”叠加“高比特清零偏差模型”构建。

## 从有偏 Nonce 到恢复私钥与账户 xprv

当原始随机数 $k_0$ 落入受限区间 $(0, 2^{256 - b})$ 时，BIP-340 签名有一个容易被忽略的细节。

签名过程中，每当 $R = k_0 \cdot G$ 的 $y$ 坐标为奇数（约 50% 概率），`cx_ecschnorr.c` 会执行取反 $k = n - k_0$。取反后模 $n$ 居中表示的 $k_{\text{signed}} \in (-n/2, n/2]$ 会对称分布在 $(-2^{256 - b}, +2^{256 - b})$ 内。区间宽度从单侧 $B$ 变成双侧 $2B$，相当于有效偏差损失 1 bit，但依然构成标准的隐藏数问题（HNP）。

攻击链分四步完成。

1. **收集链上历史签名**。从比特币链上收集同一 `bc1p...` 地址的历史签出记录 $(R_{x,i}, s_i, m_i)$。
2. **构造 Kannan 嵌入格与 LLL 归约**。利用 $k_{i,\text{signed}} = (s_i - e_i \cdot d) \bmod n$ 与对称界 $|k_{i,\text{signed}}| < B$ 构造 $m + 2$ 维整数格，对私钥 $d$ 居中偏移 $n/2$ 并采用 300 位高精度 `Decimal` Gram-Schmidt 执行 LLL 归约。
3. **提取私钥并伪造签名**。从归约后的短向量直接读出 Taproot tweaked 私钥 $d'$，验证 $d' \cdot G$ 的横坐标等于 $Q_x$ 后，即可签出转移该地址资产的合法交易。
4. **BIP-341 去调整与 `xpub` 级联风险**。若攻击者同时掌握该账户的扩展公钥 `xpub`，可先按 BIP-341 去调整 $d = (d' - H_{\text{TapTweak}}(P_x)) \bmod n$ 还原内部子私钥，再对非硬化 BIP-32 派生求逆 $d_{\text{parent}} = (d - I_L) \bmod n$，进而导出整个 Taproot 账户的 `xprv`。这不会波及硬化隔离的 `bc1q` 账户或 24 词助记词。

## 本地复现与 69 组阈值相变实测

### 单点修复对比

我们在本地使用纯 Python 3 标准库编写了 `poc.py`，完整实现 secp256k1 雅可比点乘、BIP-340 签验、BIP-341 TapTweak、Bech32m 地址编码、BIP-32 非硬化派生以及 300 位精度 LLL 求解器。脚本首先通过 BIP-340 官方测试向量 #0，并在两组独立随机种子（`42` 与 `1337`）下完成修复前后对比。

| 场景 | 签名模式 | 原始偏差位数 | 签名数 | 原始 nonce 最大比特 | 私钥恢复 | 伪造交易签验 | BIP-341 去调整 | xpub 提权至 xprv | 归约耗时 (`seed=42` / `1337`) |
| :--- | :--- | ---: | ---: | ---: | :---: | :---: | :---: | :---: | ---: |
| `1_vuln_pre2.6.0_8bit` | `CX_RND_TRNG` | 8 bit | 45 | 248 | 成功 | 通过 | 通过 | 通过 | `4.15s` / `5.74s` |
| `2_vuln_pre2.6.0_7bit_raw` | `CX_RND_TRNG` | 7 bit（居中 6 bit） | 54 | 249 | 成功 | 通过 | 通过 | 通过 | `6.87s` / `7.43s` |
| `3_patched_2.6.0_biased_aux` | `CX_RND_PROVIDED` | 8 bit | 54 | 256 | 失败 | 否 | 否 | 否 | `6.75s` / `7.22s` |
| `4_patched_2.6.0_zero_aux` | `CX_RND_PROVIDED` | 全零 RNG | 54 | 256 | 失败 | 否 | 否 | 否 | `7.39s` / `7.02s` |

复现表明，在 `2.6.0` 的 `CX_RND_PROVIDED` 路径下，即使传入同样的 8 bit 偏差随机数或完全退化的全零 `aux_rand`，BIP-340 合成 nonce 仍保持满 256 bit 分布，同一格归约攻击无法恢复私钥。

### 69 组阈值相变扫描

为量化验证社区讨论的“同一私钥签名超过 50 次会被恢复私钥”这一命题，我们编写 `verify_threshold.py` 在 8 核并发下完成 69 组独立 LLL 试验（总墙钟耗时 `57.19s`），覆盖 `m = 38` 至 `m = 60` 的相变区间以及 3 组 `m = 51` 阴性对照。

| 组别 | 原始偏差 (bit) | 居中有效偏差 (bit) | 签名数 $m$ | 累计泄露位数 | 恢复次数 / 试验数 | 成功率 | 耗时中位数 (s) | 耗时范围 (s) |
| :--- | ---: | ---: | ---: | ---: | :---: | ---: | ---: | :---: |
| `vuln` | 8 | 7 | 38 | 266 | `2/5` | 40.0% | 3.13 | `2.85-3.15` |
| `vuln` | 8 | 7 | 42 | 294 | `5/5` | 100.0% | 3.82 | `3.72-4.06` |
| `vuln` | 8 | 7 | 45 | 315 | `5/5` | 100.0% | 4.41 | `4.20-4.56` |
| `vuln` | 8 | 7 | 51 | 357 | `10/10` | 100.0% | 6.10 | `5.93-6.27` |
| `vuln` | 7 | 6 | 46 | 276 | `1/5` | 20.0% | 5.18 | `5.12-5.50` |
| `vuln` | 7 | 6 | 50 | 300 | `3/5` | 60.0% | 5.87 | `5.39-6.28` |
| `vuln` | 7 | 6 | 51 | 306 | `8/10` | 80.0% | 6.13 | `5.86-6.37` |
| `vuln` | 7 | 6 | 54 | 324 | `4/5` | 80.0% | 6.98 | `6.65-7.05` |
| `vuln` | 6 | 5 | 51 | 255 | `0/5` | 0.0% | 6.10 | `5.86-6.27` |
| `vuln` | 6 | 5 | 60 | 300 | `0/5` | 0.0% | 9.30 | `8.77-9.37` |
| `ctrl_unbiased_os` | 0 | 0 | 51 | 0 | `0/3` | 0.0% | 6.36 | `6.34-6.38` |
| `ctrl_patched_app` | 8 | 0 | 51 | 0 | `0/3` | 0.0% | 6.14 | `6.11-6.14` |
| `ctrl_diff_keys` | 8 | 0 | 51 | 0 | `0/3` | 0.0% | 5.99 | `5.76-6.25` |

上述对照证明，超过 50 次恢复私钥属于**有前提的条件成立**。在 `m = 51` 处，恢复成败同时受限于未修补 OS 固件（`ctrl_unbiased_os` 恢复 `0/3`）、同一 tweaked 私钥复用（`ctrl_diff_keys` 分散在 51 个子地址恢复 `0/3`）、以及单次签名有效泄露位数必须跨过信息论下界 $256 / 51 = 5.02\text{ bit}$（`6 bit` 原始偏差在 51 次下仅泄露 255 bit，恢复 `0/5`）。

## “超过 50 次”是不是硬性底线

结论很明确：**50 次不是硬性密码学下限，低于 50 次依然可能恢复私钥。**

1. **信息论下限由单次有效泄露位数决定**。唯一恢复 256 bit 私钥的理论下界为 $m > 256 / b_{\text{eff}}$。本地标准 LLL 试验在低于 50 次时已测出成功样本。8 bit 原始偏差下，38 次恢复 `2/5`（40.0%），42 次达 `5/5`（100.0%）；7 bit 原始偏差下，46 次已恢复 `1/5`（20.0%）。
2. **更强的离线算力会继续压低门槛**（理论推断，本地未测 BKZ）。标准 LLL 只是耗时数秒的最低基线，通常比理论下界多出 15% 至 30% 的签名数冗余。若攻击者对公开链上签名投入 BKZ-20 至 BKZ-60 并配合子集筛选，所需签名次数可进一步向 $256 / b_{\text{eff}}$ 逼近。
3. **风险是连续概率曲线，不是 50 次处的开关**。恢复成功率不会在 49 次时突变归零。只要曾在未修补 OS 与 App `< 2.6.0` 下从同一 `bc1p...` 地址多次签出，升级后直接迁移资产才是稳妥选择。

## 给比特币与 Ledger 用户的四条建议

1. **先升级再签名**。连接 Ledger Live 检查设备状态，将设备 OS 更新至最新版本（Stax `1.11.2`、Flex 与 Nano S+ `1.7.2`、Nano X `2.8.2`、Nano Gen5 `1.2.2`），同时将 Bitcoin App 升级至 `2.6.0` 或更高版本；如果你还使用 Kaspa、Qtum、Acre、Babylon Vault、Core、Hashi 或 Solar，一并更新并重装对应应用。
2. **迁移曾签出过的 `bc1p...` 地址资产**。即使旧地址的历史转出次数不到 50 次，只要曾在未更新状态下对外签出过交易，更新完成后应将剩余 BTC 以及 Ordinals、Runes 资产转入全新的地址（Native SegWit `bc1q...` 或新生成的 Taproot 地址），不要继续留存。
3. **停止高频复用单一 Taproot 地址**。在铸造铭文、交互 Runes 或日常转账时，每次尽量使用钱包生成的新找零与收款地址，避免在同一个 `bc1p...` 地址上累积大量历史转出签名。
4. **注意 `xpub` 暴露风险并按需更换助记词**。如果你曾把 Taproot 账户的 `xpub` 导入过第三方软件钱包、区块浏览器或记账工具，同时该账户下又有高频签出过的地址，最稳妥的做法是在已升级的设备上生成一套全新的 24 词助记词并完成资产迁移。

## 参考链接

- 本文 X 长文版本：https://x.com/qiwihuix/status/2131689657415156200
- 余弦（`@evilcos`）推文：https://x.com/evilcos/status/2131205932436856998
- Robert Clarke（`@robertjfclarke`）安全预警：https://x.com/robertjfclarke/status/2131155113192329631
- `LedgerHQ/app-bitcoin` PR #574：https://github.com/LedgerHQ/app-bitcoin/pull/574
- `LedgerHQ/app-bitcoin` 修复 commit `e2efbae9`：https://github.com/LedgerHQ/app-bitcoin/commit/e2efbae98a16e34cc8614f935e075a1622b5ea10
- `LedgerHQ/ledger-secure-sdk` `cx_ecschnorr.c`：https://github.com/LedgerHQ/ledger-secure-sdk/blob/master/lib_cxng/src/cx_ecschnorr.c
- `LedgerHQ/ledger-secure-sdk` PR #1755：https://github.com/LedgerHQ/ledger-secure-sdk/pull/1755
