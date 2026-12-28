import { useEffect } from "react";
import type { ReactNode } from "react";
import { useIsMobile } from "../hooks/useIsMobile";
import { articleStyles, BlogShell } from "./Blog";

/** Shell for the plain text pages (/about, /privacy, /terms, /thanks), set like a blog post. */
export function TextPage({ title, updated, children }: {
  title: string;
  /** The "Last updated" date, as shown. Left out on pages that don't need one. */
  updated?: string;
  children: ReactNode;
}) {
  const isMobile = useIsMobile();
  const styles = articleStyles(isMobile);

  useEffect(() => {
    document.title = `${title} · GiftPicker`;
  }, [title]);

  return (
    <BlogShell disclosure={false}>
      <article style={{ maxWidth: 680, margin: "0 auto" }}>
        <h1 style={{ ...styles.title, marginTop: 0 }}>{title}</h1>
        {updated && <div style={styles.byline}>Last updated {updated}</div>}
        {children}
      </article>
    </BlogShell>
  );
}

/** The opening paragraph, a size up from the rest. */
export function Lead({ children }: { children: ReactNode }) {
  return <p style={articleStyles(useIsMobile()).lead}>{children}</p>;
}

export function Heading({ children }: { children: ReactNode }) {
  return <h2 style={articleStyles(useIsMobile()).heading}>{children}</h2>;
}

export function Text({ children }: { children: ReactNode }) {
  return <p style={articleStyles(useIsMobile()).text}>{children}</p>;
}
