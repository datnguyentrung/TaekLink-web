import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { ROUTES } from '@/constants/route.constants';
import source from '../../content/privacy-policy.vi.md?raw';
import { parsePolicy, type Inline } from '../../parsePolicy';
import { PRIVACY_POLICY_EFFECTIVE_DATE, PRIVACY_POLICY_PUBLISHED } from '../../privacy.config';
import styles from './PrivacyPolicyPage.module.scss';

const blocks = parsePolicy(source);
const headings = blocks.filter((block) => block.type === 'heading');

function RichText({ content }: { content: Inline[] }) {
  return content.map((part, index) => {
    if (part.href) {
      const external = part.href.startsWith('https:');
      return (
        <a key={index} href={part.href} {...(external && { target: '_blank', rel: 'noreferrer' })}>
          {part.text}
        </a>
      );
    }
    return part.bold ? <strong key={index}>{part.text}</strong> : <span key={index}>{part.text}</span>;
  });
}

export default function PrivacyPolicyPage() {
  // The table of contents would fill a whole phone screen, so it starts closed there.
  const phone = useMediaQuery('(max-width: 767px)');

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Chính sách quyền riêng tư | TaekLink';
    return () => {
      document.title = previousTitle;
    };
  }, []);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link to={ROUTES.LOGIN} className={styles.brand}>
          <img src="/images/logo/taeklink-logo.png" alt="" width={32} height={32} />
          <span>TaekLink</span>
        </Link>
      </header>

      <main className={styles.content}>
        {blocks.map((block, index) => {
          switch (block.type) {
            case 'title':
              return (
                <div key={index} className={styles.intro}>
                  <h1>{block.text}</h1>
                  {PRIVACY_POLICY_PUBLISHED ? (
                    <p className={styles.meta}>Ngày hiệu lực: {PRIVACY_POLICY_EFFECTIVE_DATE}</p>
                  ) : (
                    <p className={styles.draft} role="note">
                      Bản dự thảo, chưa có hiệu lực.
                    </p>
                  )}
                  <nav aria-label="Mục lục" className={styles.toc}>
                    <details open={!phone}>
                      <summary>Mục lục</summary>
                      <ul>
                        {headings.map((heading) => (
                        <li key={heading.id}>
                          <a href={`#${heading.id}`}>{heading.text}</a>
                        </li>
                      ))}
                      </ul>
                    </details>
                  </nav>
                </div>
              );
            case 'heading':
              return (
                <h2 key={index} id={block.id}>
                  {block.text}
                </h2>
              );
            case 'paragraph':
              return (
                <p key={index}>
                  <RichText content={block.content} />
                </p>
              );
            case 'list':
              return (
                <ul key={index}>
                  {block.items.map((item, i) => (
                    <li key={i}>
                      <RichText content={item} />
                    </li>
                  ))}
                </ul>
              );
            case 'table':
              return (
                <div key={index} className={styles.tableScroll} tabIndex={0} role="region" aria-label="Bảng dữ liệu">
                  <table>
                    <thead>
                      <tr>
                        {block.head.map((cell, i) => (
                          <th key={i} scope="col">
                            <RichText content={cell} />
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {block.rows.map((row, r) => (
                        <tr key={r}>
                          {row.map((cell, i) => (
                            <td key={i}>
                              <RichText content={cell} />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
          }
        })}
      </main>
    </div>
  );
}
