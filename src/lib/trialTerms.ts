/**
 * Terms of service and privacy notice shown before free-trial code redemption.
 */
import type { LangCode } from "@/i18n";

export interface LegalSection {
  /** Empty for an introduction without a heading. */
  heading: string;
  paragraphs: string[];
  /** Numbered points under the paragraphs. */
  items?: string[];
}

export interface LegalDocument {
  title: string;
  updated: string;
  sections: LegalSection[];
}

const TRIAL_TERMS_ZH: LegalDocument = {
  title: "OverlayTrans 免费试用服务协议",
  updated: "最后更新：2026-12-06",
  sections: [
    {
      heading: "1. 这是什么服务",
      paragraphs: [],
      items: [
        "“免费试用”是 OverlayTrans 的可选功能。兑换体验码后，Speed 模式会将屏幕识别出的文字与最近上下文、Quality 模式（若所兑换路线支持图像）会将当前采集框截图，通过 HTTPS 加密转发至 OverlayTrans 维护者运营的试用网关，由网关内存转发给上游模型服务（海外直连：Gemini / OpenAI；大陆优化：阿里云百炼 Qwen）完成翻译并返回译文。",
        "试用免费但设有额度：每个令牌每日设有翻译条数上限（北京时间 0 点重置），部分体验码还设有总条数、过期时间及按美元微额计算的全局/单令牌成本上限；详情在设置页展示。",
        "维护者保留调整额度、临时限流、暂停或终止免费试用服务的权利，并会在软件内或项目发布页面通知。",
        "本试用服务由 OverlayTrans 维护者个人运营，与 Google Gemini、OpenAI、阿里云百炼及 DeepSeek 均无合作、背书或授权关系。",
      ],
    },
    {
      heading: "2. 译文由 AI 生成",
      paragraphs: [],
      items: [
        "译文由人工智能模型自动生成，界面会显示“AI 翻译”标识。",
        "译文可能存在错译或漏译，不适用于法律、医疗、金融、安全关键或高准确性要求场景。",
      ],
    },
    {
      heading: "3. 使用规范",
      paragraphs: ["使用本服务即表示你同意："],
      items: [
        "仅将本服务用于常规游戏、视频或桌面文本的屏幕翻译；",
        "不提交违法、侵权或恶意内容；",
        "不绕过并发、日额度或成本上限，不倒卖、批量抓取或共享兑换码，不在 OverlayTrans 以外的程序或脚本中调用试用令牌；",
        "不对试用网关执行扫描、压测、注入或干扰服务可用性的行为。",
      ],
    },
    {
      heading: "",
      paragraphs: ["违反上述规范的，维护者可不经事先通知直接停用相关兑换码及令牌。"],
    },
    {
      heading: "4. 兑换码与令牌",
      paragraphs: [],
      items: [
        "个人兑换码仅限单人兑换一次；公开活动兑换码同一网络受频率与名额限制。兑换码免费发放，禁止任何形式的倒卖或商业转售。",
        "兑换后的试用令牌保存在本地配置文件中，请勿泄露给他人。若令牌遗失或怀疑泄露，请发送邮件至 trial@meetgloss.com 联系停用（邮件中仅提供设置页显示的 t_ 开头令牌编号，请勿发送完整令牌）。",
      ],
    },
    {
      heading: "5. 隐私保护",
      paragraphs: [
        "试用数据处理的完整说明见下方《OverlayTrans 免费试用隐私说明》。简言之：网关仅在请求处理期间于内存中转原文、截图与译文，不落盘、不写入日志，不保存原始 IP 地址。",
      ],
    },
    {
      heading: "6. 服务可用性与免责",
      paragraphs: [
        "免费试用按“现状”提供，不承诺绝对不中断或无误差。因上游接口、网络波动、预算耗尽或维护导致服务中断时，维护者将尽量恢复，但不承担赔偿责任（适用法律另有强制规定的除外）。",
      ],
    },
    {
      heading: "7. 反馈、投诉与举报",
      paragraphs: [
        "如对译文、服务行为或本协议有任何疑问、投诉或侵权举报，请发送邮件至 trial@meetgloss.com，并附上问题描述以及报错详情中的请求编号（X-Request-Id）或令牌编号（t_ 开头）。我们将在 15 个工作日内受理并回复。",
      ],
    },
    {
      heading: "8. 协议更新与维护者信息",
      paragraphs: [],
      items: [
        "本协议随软件或网关版本更新；重大变更将在应用内提示，继续使用试用即视为同意更新后的条款。",
        "服务运营方：OverlayTrans 维护者；联系邮箱：trial@meetgloss.com。",
      ],
    },
  ],
};

const TRIAL_PRIVACY_ZH: LegalDocument = {
  title: "OverlayTrans 免费试用隐私说明",
  updated: "最后更新：2026-12-06",
  sections: [
    {
      heading: "",
      paragraphs: [
        "本说明仅适用于 OverlayTrans 的“免费试用”功能。当你使用自己的 API Key 或“本地模式（Local）”时，数据直接发往你自己指定的服务商或完全留在本机内存中运行，不经过 OverlayTrans 试用网关。",
      ],
    },
    {
      heading: "谁在处理你的数据",
      paragraphs: ["运营方：OverlayTrans 维护者，联系邮箱：trial@meetgloss.com。"],
    },
    {
      heading: "处理哪些数据、目的与保留期限",
      paragraphs: [
        "翻译原文、近期上下文（Speed 模式）及采集框截图（仅开启 Quality 图像翻译时）：仅用于在内存中转发至对应路线的上游模型完成本次翻译。试用网关和日志均不写入、不留存任何原文、截图或译文内容。",
        "兑换码与试用令牌：用于鉴权和状态校验。服务端仅保存其 SHA-256 摘要，不存明文；相关记录在试用活动或令牌结束后 90 天内清理。",
        "令牌编号（t_ 开头）、所属批次、线路、用量与到期时间：用于每日/总条数与微额成本额度核算，保留期限同上（结束后 90 天内删除）。",
        "网络 IP 摘要：用于限流和同一网络防重领。网关不保存原始 IP，仅使用按日轮换的加盐哈希（日志保留不超过 30 天）；公开码防重领的单码摘要随该兑换码记录一同在结束后 90 天内清理。",
        "请求时间戳、耗时、模型名称、Token 用量估计、状态码与请求编号（X-Request-Id）：用于故障排查与预算控制，明细日志最多保留 30 天；不含任何个人识别信息的每日汇总成本记录保留 120 天。",
      ],
    },
    {
      heading: "第三方上游与服务器位置",
      paragraphs: [
        "根据你领取的路线，请求仅在内存中经由位于中国香港或欧洲的 HTTPS 试用网关节点转发至对应上游模型服务方：海外直连路线（Direct）发往 Google（Gemini）或 OpenAI，大陆优化路线（Mainland）发往阿里云百炼（Qwen）。上游服务商对模型推理请求的处理受其各自隐私政策约束。",
        "除完成本次翻译必需的上游模型调用或法律法规强制要求外，我们不会向任何第三方出售、共享或提供你的数据。",
      ],
    },
    {
      heading: "切勿提交敏感信息",
      paragraphs: ["请不要将屏幕采集框对准身份证件、银行卡密码、支付验证码、病历或其他高度敏感的个人隐私内容。"],
    },
    {
      heading: "你的权利与联系方式",
      paragraphs: ["你可通过 trial@meetgloss.com（附上 t_ 开头令牌编号）申请："],
      items: [
        "立即停用并清除你的试用令牌记录；",
        "查询与该令牌编号关联的剩余额度与日志保留状态；",
        "对数据处理提出疑问或向适用监管机构投诉。",
      ],
    },
    {
      heading: "",
      paragraphs: ["我们将在 15 个工作日内回复处理结果。未满 14 周岁或所在法域规定的未成年人，请在监护人同意与指导下使用。"],
    },
  ],
};

const TRIAL_TERMS_EN: LegalDocument = {
  title: "OverlayTrans Free Trial Terms of Service",
  updated: "Last updated: 2026-12-06",
  sections: [
    {
      heading: "1. Scope of Service",
      paragraphs: [],
      items: [
        "\"Free Trial\" is an optional feature inside OverlayTrans. Once you redeem an invite code, Speed mode OCR text (with short recent context) and, when supported and enabled by your route, Quality mode capture screenshots are transmitted over HTTPS through the trial gateway operated by the OverlayTrans Maintainer to upstream inference providers (Direct track: Gemini / OpenAI; Mainland track: Alibaba Qwen).",
        "Access is free but subject to daily quotas (resetting at midnight Beijing time), optional lifetime caps, expiration timestamps, and server-side cost safeguards shown in Settings.",
        "The Maintainer may adjust limits, throttle traffic, or pause or retire the trial service at any time with notice in the app or release notes.",
        "The Free Trial is operated independently by the OverlayTrans Maintainer and is not affiliated with or endorsed by Google, OpenAI, Alibaba Cloud, or DeepSeek.",
      ],
    },
    {
      heading: "2. AI-Generated Output",
      paragraphs: [],
      items: [
        "Translations are generated automatically by AI models and marked with an \"AI Translated\" badge in the overlay.",
        "Outputs may contain inaccuracies or omissions and must not be relied upon for legal, medical, financial, or safety-critical use.",
      ],
    },
    {
      heading: "3. Acceptable Use",
      paragraphs: ["By redeeming a code you agree to:"],
      items: [
        "Use the service only for personal on-screen game, video, or desktop translation inside OverlayTrans;",
        "Not submit unlawful, abusive, or infringing content;",
        "Not bypass rate/quota controls, resell invite codes, automate bulk scraping, or reuse trial tokens outside OverlayTrans;",
        "Not probe, overload, or disrupt the gateway infrastructure.",
      ],
    },
    {
      heading: "",
      paragraphs: ["Violating these rules may result in immediate revocation of the affected token without prior notice."],
    },
    {
      heading: "4. Invite Codes and Tokens",
      paragraphs: [],
      items: [
        "Personal invite codes can be redeemed once; public codes are limited per network and capacity. Codes are strictly complimentary and may not be sold.",
        "Your trial token stays on your device. If lost or compromised, email trial@meetgloss.com with your public token ID (starting with t_)—never send the secret token itself—so it can be revoked.",
      ],
    },
    {
      heading: "5. Privacy Summary",
      paragraphs: [
        "See the Free Trial Privacy Notice below. In short: translated text, screenshots, and outputs stay strictly in memory during each request and are never written to disk or logs.",
      ],
    },
    {
      heading: "6. Availability and Disclaimer",
      paragraphs: [
        "The trial is provided \"as is\" without uptime or accuracy guarantees. Interruptions caused by upstream APIs, network conditions, or exhausted budgets incur no liability except where required by mandatory law.",
      ],
    },
    {
      heading: "7. Contact and Reports",
      paragraphs: [
        "Questions, abuse reports, or takedown requests may be sent to trial@meetgloss.com with your token ID (t_...) or X-Request-Id from the error panel. We respond within 15 business days.",
      ],
    },
    {
      heading: "8. Changes and Operator",
      paragraphs: [],
      items: [
        "These terms may be updated in future releases; continued use of the trial after notice constitutes acceptance.",
        "Operator: OverlayTrans Maintainer · Contact: trial@meetgloss.com.",
      ],
    },
  ],
};

const TRIAL_PRIVACY_EN: LegalDocument = {
  title: "OverlayTrans Free Trial Privacy Notice",
  updated: "Last updated: 2026-12-06",
  sections: [
    {
      heading: "",
      paragraphs: [
        "This notice applies only to the optional Free Trial feature. When using your own API key or offline Local mode, translation traffic goes directly to your chosen provider or stays entirely on your computer.",
      ],
    },
    {
      heading: "Data Controller",
      paragraphs: ["OverlayTrans Maintainer · Email: trial@meetgloss.com."],
    },
    {
      heading: "Data Processed and Retention",
      paragraphs: [
        "Source text, recent dialogue context (Speed mode), and captured screenshots (only when Quality mode is enabled on a vision route): held strictly in memory while relaying the request to upstream translation models. Neither source content nor translations are saved to disk or logged.",
        "Invite codes and trial tokens: stored solely as SHA-256 hashes for authentication; purged within 90 days after the campaign or token ends.",
        "Token ID (t_...), batch ID, route, usage counters, and expiry: retained for quota enforcement and purged within 90 days after expiration.",
        "IP rate-limit digest: raw IP addresses are not stored. Daily rotating salted hashes are used in memory for rate limiting (gateway operational logs retained at most 30 days; per-code anti-abuse hashes for public codes purged within 90 days of campaign end).",
        "Timestamps, latency, model ID, token estimate, HTTP status, and X-Request-Id: kept up to 30 days for troubleshooting; non-personal daily aggregate cost totals retained for 120 days.",
      ],
    },
    {
      heading: "Upstream Subprocessors",
      paragraphs: [
        "Depending on your redeemed route, requests are relayed over HTTPS in memory to Google (Gemini) or OpenAI on the Direct track, or Alibaba Cloud Model Studio (Qwen) on the Mainland track. Those providers process inference inputs under their respective privacy policies. We never sell or share data with third parties except as necessary for inference or required by law.",
      ],
    },
    {
      heading: "Do Not Submit Sensitive Data",
      paragraphs: ["Never aim the capture frame at government IDs, passwords, banking details, medical records, or other confidential credentials."],
    },
    {
      heading: "Your Rights",
      paragraphs: ["Write to trial@meetgloss.com with your t_ token ID to:"],
      items: [
        "Revoke and delete records associated with your token;",
        "Request information about stored quota metadata;",
        "Raise privacy objections or contact your local data protection authority.",
      ],
    },
    {
      heading: "",
      paragraphs: ["Requests are answered within 15 business days. Minors under applicable law should use the trial only with guardian consent."],
    },
  ],
};

export function getTrialTerms(lang: LangCode): LegalDocument {
  return lang === "en" ? TRIAL_TERMS_EN : TRIAL_TERMS_ZH;
}

export function getTrialPrivacy(lang: LangCode): LegalDocument {
  return lang === "en" ? TRIAL_PRIVACY_EN : TRIAL_PRIVACY_ZH;
}

export const TRIAL_TERMS: LegalDocument = TRIAL_TERMS_ZH;
export const TRIAL_PRIVACY: LegalDocument = TRIAL_PRIVACY_ZH;
