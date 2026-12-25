export type MarkdownInline =
  | { type: 'text'; value: string }
  | { type: 'strong'; children: MarkdownInline[] }
  | { type: 'em'; children: MarkdownInline[] }
  | { type: 'code'; value: string }
  | { type: 'link'; url: string; children: MarkdownInline[] }

export type MarkdownBlock =
  | { type: 'heading'; level: 2 | 3 | 4; children: MarkdownInline[] }
  | { type: 'paragraph'; children: MarkdownInline[] }
  | { type: 'list'; ordered: boolean; items: MarkdownInline[][] }
  | { type: 'blockquote'; children: MarkdownBlock[] }
  | { type: 'code'; lang?: string; value: string }
  | { type: 'hr' }

export type ChangelogCategory = {
  name: string
  items: MarkdownInline[][]
}

export type ChangelogRelease = {
  version: string
  date: string | null
  isUnreleased: boolean
  categories: ChangelogCategory[]
}

export type PostMeta = {
  slug: string
  title: string
  date: string
  summary: string
  draft: boolean
}

export type Post = PostMeta & { body: MarkdownBlock[] }

export type UpdatesContent = {
  changelog: ChangelogRelease[]
  posts: Post[]
}
