/** Parts whose arithmetic was compared with an independent program but that no real measurement has confirmed yet, and
 * those that rest on a derivation of this program instead of a published method. They say so on the page, in the files
 * they write, in the help and in the theory. A line goes away together with its gap in docs/EVIDENCE.md. */
export const UNPROVEN = {
  pads: '驗證中：用 NIST 公開的晶圓量測驗證過，電路板上的焊錫焊墊還沒有公開的量測可以驗證。',
  adapter: '自行推導：找轉接頭的算法是本程式自己推導的，不是已發表的方法。用公開的同軸和電路板量測驗證過；校正檔的格式只在一種 PNA 上驗證過。',
} as const;
