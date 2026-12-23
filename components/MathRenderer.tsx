import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';

interface MathRendererProps {
  content: string;
  className?: string;
}

const MathRenderer: React.FC<MathRendererProps> = ({ content, className = '' }) => {
  const cleanContent = (text: string) => {
    if (!text) return '';
    return text
      .replace(/\[\[INSTRUCTION\]\]([\s\S]*?)\[\[\/INSTRUCTION\]\]/g, '**$1**\n\n')
      .replace(/\[\[CITATION\]\]([\s\S]*?)\[\[\/CITATION\]\]/g, '\n\n_$1_')
      .replace(/\[\[BOLD\]\]([\s\S]*?)\[\[\/BOLD\]\]/g, '**$1**')
      .replace(/\[\[RED\]\]([\s\S]*?)\[\[\/RED\]\]/g, '**$1**')
      .replace(/\[\[U\]\]([\s\S]*?)\[\[\/U\]\]/g, '_$1_')
      .replace(/\[\[HL\]\]([\s\S]*?)\[\[\/HL\]\]/g, '**$1**');
  };

  const processedContent = cleanContent(content);

  return (
    <div className={`prose prose-sm max-w-none dark:prose-invert ${className} text-inherit break-words`}>
      <ReactMarkdown
        remarkPlugins={[remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          p: ({ node, ...props }) => <span className="block mb-1 last:mb-0" {...props} />,
        }}
      >
        {processedContent}
      </ReactMarkdown>
    </div>
  );
};

export default MathRenderer;
