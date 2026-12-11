export interface Source {id:string;name:string;alias?:string;bytes:ArrayBuffer}
export async function sha256(bytes:ArrayBuffer):Promise<string>{const h=await crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(h),x=>x.toString(16).padStart(2,'0')).join('')}

export function sourceLabel(s:Pick<Source,'name'|'alias'>):string{return s.alias??s.name}
