/** Parts whose arithmetic was compared with an independent program but that no real measurement has confirmed yet, and
 * those that rest on a derivation of this program instead of a published method. They say so on the page, in the files
 * they write, in the help and in the theory. A line goes away together with its gap in docs/EVIDENCE.md. */
export const UNPROVEN = {
  pads: '驗證中：算式和獨立程式比對過，還沒有用實際的空焊墊和短接焊墊板驗證。',
  adapter: '自行推導：找轉接頭的算法是本程式自己推導的，不是已發表的方法。用公開的同軸和電路板量測驗證過；校正檔的格式只在一種 PNA 上驗證過。',
} as const;
