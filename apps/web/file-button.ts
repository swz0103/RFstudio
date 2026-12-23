/** Visible button for a file input. Plain file inputs are hidden by the page style, so without this
 * there is nothing to click. The input stays in the page for its label and change handler. */
export function fileButton(input:HTMLInputElement):HTMLSpanElement{
 const span=document.createElement('span'),button=document.createElement('button');
 button.type='button';button.textContent=input.getAttribute('aria-label')??'選擇檔案';button.onclick=()=>input.click();
 span.className='file-button';span.append(button,input);return span;
}
