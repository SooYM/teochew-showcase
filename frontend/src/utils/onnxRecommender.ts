export const ONNX_CATEGORIES = [
  { id: 'tea_heritage', zh: '茶艺与潮州文化', en: 'Tea & Teochew Heritage' },
  { id: 'culinary', zh: '潮汕非遗美食', en: 'Teochew Culinary Arts' },
  { id: 'tech_ai', zh: '红头船 AI 与科技', en: 'Red-Head Boat AI & Tech' },
  { id: 'business_trade', zh: '潮商商贸对接', en: 'Teochew Business & Trade' },
  { id: 'arts_opera', zh: '潮剧潮乐与工艺', en: 'Teochew Opera & Crafts' },
  { id: 'tourism_walk', zh: '文旅与半日游', en: 'Tourism & Heritage Walks' },
] as const;

export type OnnxCategoryId = (typeof ONNX_CATEGORIES)[number]['id'];
