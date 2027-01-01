/** Parts whose arithmetic was compared with an independent program but that no real measurement has confirmed yet.
 * They say so on the page, in the files they write, in the help and in the theory. A line goes away together with its
 * gap in docs/EVIDENCE.md. */
export const UNPROVEN = {
  pads: '驗證中：算式和獨立程式比對過，還沒有用實際的空焊墊和短接焊墊板驗證。',
  adapter: '驗證中：只用過一種 PNA 的檔案，還沒有公開的量測可以獨立比對。',
  impedance: '驗證中：由匹配算出的線的阻抗，只用合成板子檢查過，還沒有用實際量測驗證。',
} as const;
