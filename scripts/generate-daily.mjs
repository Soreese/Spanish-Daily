import fs from 'node:fs';
import path from 'node:path';

const GEMINI_KEY = process.env.GEMINI_API_KEY;
const UNSPLASH_KEY = process.env.UNSPLASH_ACCESS_KEY;

if (!GEMINI_KEY) {
  throw new Error('缺少 GEMINI_API_KEY，请在 GitHub Secrets 中配置。');
}

const today = new Date().toISOString().slice(0, 10);

// 1. 让 Gemini 生成今日地道西语场景课程
const prompt = `
你是一位母语为西班牙语的私教。请为正在进行“30天西语情绪菜单”学习的初学者，生成今天的场景式西语学习内容（日期：${today}）。
要求：
- 选择一个真实的旅游或日常场景（如点咖啡、问路、酒店入住、菜市场买水果、坐地铁、小酒馆闲聊等）。
- 提供 4 句极其地道、口语化的高频表达（包含“Drop-the-yo”句型或基础动词 quiero/necesito/tengo/voy/puedo 或常用过去时）。
- 提供 1 个英文图片搜索关键词 image_query（用于搜索场景实景图，例如 "madrid cafe ordering coffee"）。
- 严格只输出合法的 JSON，不要包含 \`\`\`json 标记，格式如下：
{
  "date": "${today}",
  "scene_title": "场景中文标题",
  "scene_subtitle": "一句话介绍今天学什么",
  "image_query": "english keywords for scene photo",
  "video_keyword": "Dreaming Spanish 或 YouTube 搜索关键词",
  "phrases": [
    {
      "es": "西语原句",
      "zh": "地道中文意思",
      "lit": "字面直译（帮助理解逻辑）",
      "tip": "一句话语法或地道用法小贴士",
      "example": "简短对话例句（西语）"
    }
  ]
}
`;

const geminiRes = await fetch(
`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${GEMINI_KEY}`,  {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json' }
    })
  }
);

const geminiData = await geminiRes.json();
const rawText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text;
if (!rawText) {
  throw new Error('Gemini 返回异常: ' + JSON.stringify(geminiData));
}
const lesson = JSON.parse(rawText);

// 2. 自动去 Unsplash 拉取高清场景图（没配 Key 则用默认图）
lesson.image_url = 'https://images.unsplash.com/photo-1511920170033-f8396924c348?auto=format&fit=crop&w=1200&q=80';
if (UNSPLASH_KEY && lesson.image_query) {
  try {
    const imgRes = await fetch(
      `https://api.unsplash.com/search/photos?query=${encodeURIComponent(lesson.image_query)}&per_page=1&orientation=landscape`,
      { headers: { Authorization: `Client-ID ${UNSPLASH_KEY}` } }
    );
    const imgData = await imgRes.json();
    if (imgData?.results?.[0]?.urls?.regular) {
      lesson.image_url = imgData.results[0].urls.regular;
    }
  } catch (e) {
    console.warn('Unsplash 图片获取失败，使用默认图片', e);
  }
}

// 3. 保存到 data/daily.json，并追加到历史记录 data/history.json
const dataDir = path.join(process.cwd(), 'data');
fs.mkdirSync(dataDir, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'daily.json'), JSON.stringify(lesson, null, 2));

const historyPath = path.join(dataDir, 'history.json');
let history = [];
if (fs.existsSync(historyPath)) {
  history = JSON.parse(fs.readFileSync(historyPath, 'utf-8'));
}
history = [lesson, ...history.filter(item => item.date !== today)].slice(0, 30);
fs.writeFileSync(historyPath, JSON.stringify(history, null, 2));

console.log(`✅ 已生成 ${today} 的课程：${lesson.scene_title}`);
