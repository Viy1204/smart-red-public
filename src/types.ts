export enum BlockType {
  Paragraph = 'paragraph',
  Heading = 'heading',
  CodeBlock = 'code_block',
  MathBlock = 'math_block',
  Mermaid = 'mermaid',
  Image = 'image',
  Table = 'table',
  Blockquote = 'blockquote',
  Callout = 'callout',
  List = 'list',
  HorizontalRule = 'horizontal_rule',
  Spacer = 'spacer',
}

export interface FrontmatterMeta {
  subtitle?: string;
  series?: string;
  cover?: string;
  preset?: string;
}

export interface SemanticBlock {
  type: BlockType;
  content: string;
  metadata?: Record<string, unknown>;
  children?: SemanticBlock[];
}
