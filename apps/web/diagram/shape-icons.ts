import type {ShapeOperation} from '../../../packages/rf-visio/shape-ops';
/** What can be made of overlapping shapes: name, icon and what it does, for the panel and the menu. */
export const OPERATIONS:readonly (readonly [ShapeOperation,string,string,string])[]=[
 ['union','聯集','M4 4h10v6h6v10H10v-6H4z','合成一個外形'],
 ['fragment','分割','M4 4h10v10H4zM10 10h10v10H10z','沿著所有交界切開；用線切圓就得到半圓'],
 ['subtract','相減','M14 10V4H4v10h6M10 14v6h10V10h-4M10 14v-4h4','用上面的圖形挖掉最下面的'],
 ['intersect','交集','M4 4h10v6M4 4v10h6M10 10h4v4h-4zM11 12h2M20 10v10H10','只留重疊的地方'],
 ['combine','挖空','M4 4h10v6h6v10H10v-6H4zM10 10h4v4h-4z','重疊的地方變成空的'],
 ['trim','修剪','M4 20L20 4M4 4l6 6M14 14l6 6','在交點把線切斷，刪掉不要的那段'],
 ['join','接合','M4 18L10 8M14 8l6 10M10 8h4','把線接成一條'],
];
