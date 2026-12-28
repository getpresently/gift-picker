import { useEffect } from "react";
import { useIsMobile } from "../hooks/useIsMobile";
import { AppLink, articleStyles, BlogShell } from "./Blog";

/** /about: who runs GiftPicker, how gifts are chosen, and how to reach us. Set like a blog post. */
export function AboutPage() {
  const isMobile = useIsMobile();
  const { title, heading, lead, text, link } = articleStyles(isMobile);

  useEffect(() => {
    document.title = "About us · GiftPicker";
  }, []);

  return (
    <BlogShell disclosure={false}>
      <article style={{ maxWidth: 680, margin: "0 auto" }}>
        <h1 style={{ ...title, marginTop: 0 }}>About us</h1>
        <p style={lead}>
          GiftPicker is a free gift finder. You answer five quick questions about the person you're shopping for, and we
          show you gifts that suit them, with a price and a link to buy each one.
        </p>

        <h2 style={heading}>How it started</h2>
        <p style={text}>
          GiftPicker began in 2021 as a side project by a team of interns at{" "}
          <a href="https://getpresently.com" target="_blank" rel="noopener" style={link}>
            Presently
          </a>
          , which started as a group gifting platform. It was #3 Product of the Day on Product Hunt when it launched.
          People kept using it, so in 2026 we rebuilt it with a much bigger catalog. You can read{" "}
          <AppLink to="/blog/introducing-giftpicker-2-0" style={link}>
            the full story on our blog
          </AppLink>
          .
        </p>

        <h2 style={heading}>How we choose gifts</h2>
        <p style={text}>
          Our team picks every gift by hand, from more than 800 brands. We look for things people will be excited to
          open, we check the price and the store link, and we take gifts out when they sell out or something better comes
          along.
        </p>
        <p style={text}>
          The quiz then ranks the catalog by how well each gift fits your answers. What the person is into counts the
          most.
        </p>

        <h2 style={heading}>Contact us</h2>
        <p style={text}>
          Have a question, a broken link to report, or a gift we should know about? Email{" "}
          <a href="mailto:hello@giftpicker.io" style={link}>
            hello@giftpicker.io
          </a>
          . If you make a product you'd like us to consider, you can{" "}
          <AppLink to="/brands" style={link}>
            submit it for a free review
          </AppLink>
          .
        </p>
      </article>
    </BlogShell>
  );
}
