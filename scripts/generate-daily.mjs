import fs from 'node:fs';
import path from 'node:path';

const GEMINI_KEY = process.env.GEMINI_API_KEY;
const UNSPLASH_KEY = process.env.UNSPLASH_ACCESS_KEY;

if (!GEMINI_KEY) {
  throw new Error('缺少 GEMINI_API_KEY，请在 GitHub Secrets 中配置。');
}

const today = new Date().toISOString().slice(0, 10);
const dataDir = path.join(process.cwd(), 'data');
const historyPath = path.join(dataDir, 'history.json');

let history = [];
if (fs.existsSync(historyPath)) {
  history = JSON.parse(fs.readFileSync(historyPath, 'utf-8'));
}

const dayNumber = Math.min(30, history.length + 1);
const stageLabel = dayNumber <= 14 ? '第1-2周' : '第3-4周';
const stageFocus =
  dayNumber <= 14
    ? '高频动词（querer, tener, ir, hacer, poder）、Drop-the-yo 句型与救命短语听辨'
    : '常用过去时（fui, comí, hablé）与旅游高频表达（点餐、问路、价格、酒店、放慢语速）';

const prompt = `
你是一位母语为西班牙语的私教。请为正在进行“30天西语情绪菜单”学习的初学者，生成今天的场景式西语学习内容。
- 日期：${today}
- 学习进度：Day ${dayNumber}（${stageLabel}）
- 阶段重点：${stageFocus}
- 选一个真实的旅游或日常场景（如点咖啡、问路、酒店入住、菜市场买水果、坐地铁、小酒馆闲聊等）。
- 提供 4 句地道口语表达，以及 2-3 轮简短的场景微对话。
- 提供 1 个英文图片搜索关键词 image_query。
- 严格只输出合法 JSON，不要包含 \`\`\`json 标记：
{
  "date": "${today}",
  "day": ${dayNumber},
  "stage": "${stageLabel}",
  "scene_title": "场景中文标题",
  "scene_subtitle": "一句话介绍今天学什么",
  "image_query": "english keywords for scene photo",
  "video_keyword": "Dreaming Spanish 或 YouTube 搜索关键词",
  "mood_tips": {
    "floor": "保底 15 分钟：10 张 Anki 卡片 + 1 条 Dreaming Spanish。",
    "energetic": "精力充沛：听 1 节 Language Transfer，再用今天的动词写 3-5 句。",
    "tired": "疲惫模式：看 1 段带西语字幕的短剧，只挑 1-3 句顺眼的存下来。",
    "social": "社交跟读：用 0.7x 听熟后录音对比，或把微对话带去外教课。"
  },
  "phrases": [
    {
      "es": "西语原句",
      "zh": "地道中文意思",
      "lit": "字面直译",
      "tip": "一句话语法或地道用法小贴士",
      "example": "简短对话例句（西语）"
    }
  ],
  "dialogue": [
    { "speaker": "A", "es": "西语台词", "zh": "中文翻译" },
    { "speaker": "B", "es": "西语台词", "zh": "中文翻译" }
  ]
}
`;

async function callGeminiWithRetry(promptText, apiKey) {
  const models = ['gemini-3.5-flash-lite', 'gemini-3-flash-preview'];
  for (const model of models) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: promptText }] }],
            generationConfig: { responseMimeType: 'application/json' }
          })
        }
      );
      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (res.ok && rawText) return rawText;

      const isTemp = res.status === 503 || res.status === 429 || data?.error?.code === 503 || data?.error?.code === 429;
      console.warn(`⚠️ ${model} 第 ${attempt} 次失败 (${res.status})`);
      if (!isTemp) throw new Error('Gemini 返回异常: ' + JSON.stringify(data));
      if (attempt < 3) await new Promise(r => setTimeout(r, 2000 * attempt));
    }
  }
  throw new Error('Gemini 连续重试后仍不可用（503/429）');
}

async function fetchYouTubeEmbed(query) {
  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.
