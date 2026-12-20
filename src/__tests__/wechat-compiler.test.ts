import { describe, expect, test } from 'bun:test';
import { compileWeChatArticle } from '../wechat-compiler';
import { BlockType } from '../types';
describe('wechat compiler',()=>{test('hygiene and references',()=>{const r=compileWeChatArticle({title:'x',blocks:[{type:BlockType.Paragraph,content:'**重要。** https://example.com'}],template:{} as any,tokens:{paper:'#fff',surface:'#eee',ink:'#111',muted:'#666',accent:'#f00',accentSoft:'#fcc',highlight:'#ff0',rule:'#ddd',codeBg:'#222',codeText:'#fff'} as any,options:{dividerMode:'ignore',darkPreview:false,baseFontSize:15,appendReferences:true}});expect(r.audit.hasStyleTag).toBe(false);expect(r.audit.references.length).toBe(1);expect(r.html).not.toContain('<mark>');expect(r.html).toContain('</strong>。')})})
