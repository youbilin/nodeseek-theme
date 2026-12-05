import '../styles/markdown-toolbar.css';

/** The markdown inserts that already live on the new-post composer. */
export const MARKDOWN_TOOLBAR_ACTIONS = [
  { id: 'bold', label: 'B', title: '插入加粗', snippet: '**加粗文字**', strong: true },
  { id: 'code', label: '代码块', title: '插入代码块', snippet: '\n```\n代码内容\n```\n', strong: false },
  { id: 'quote', label: '引用', title: '插入引用', snippet: '\n> 引用内容\n', strong: false },
  { id: 'link', label: '链接', title: '插入链接', snippet: '[链接文字](https://)', strong: false },
] as const;

export interface MarkdownToolbarProps {
  onInsert: (snippet: string) => void;
  disabled?: boolean;
}

/** Bold / code / quote / link chips for new posts, post edits, and replies. */
export function MarkdownToolbar({ onInsert, disabled = false }: MarkdownToolbarProps) {
  return (
    <div className="ns-md-tools" role="toolbar" aria-label="Markdown 工具栏">
      {MARKDOWN_TOOLBAR_ACTIONS.map((action) => (
        <button
          key={action.id}
          type="button"
          className="ns-md-tool"
          title={action.title}
          disabled={disabled}
          onClick={() => onInsert(action.snippet)}
        >
          {action.strong ? <strong>{action.label}</strong> : action.label}
        </button>
      ))}
    </div>
  );
}
