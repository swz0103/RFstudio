import {el} from './dom';
import {icon} from './frame/icons';
/** What an empty page shows: that files can be dropped here, and the first things to press. */
export function dropPlace(text:string,note:string,...actions:(HTMLElement|null)[]):HTMLElement{
 return el('div','b-drop',icon('imp'),el('p','',text),note?el('p','b-note',note):null,el('div','b-actions',...actions));
}
