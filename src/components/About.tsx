import { LegalShell, linkStyle, paragraphStyle, sectionHeadingStyle } from "./Legal";
import { AFFILIATE_DISCLOSURE } from "../data/affiliate";

/** /about: who runs GiftPicker, how gifts are chosen, how it earns, and how to reach us. */
export function AboutPage() {
  return (
    <LegalShell title="About us" updated="December 28, 2026">
      <p style={paragraphStyle}>
        GiftPicker is a free gift finder. You answer five quick questions about the person you're shopping for, and we
        show you gifts that suit them, with a price and a link to buy each one.
      </p>

      <h2 style={sectionHeadingStyle}>How it started</h2>
      <p style={paragraphStyle}>
        GiftPicker began in 2021 as a side project by a team of interns at{" "}
        <a href="https://getpresently.com" target="_blank" rel="noopener" style={linkStyle}>
          Presently
        </a>
        , which started as a group gifting platform. It was #3 Product of the Day on Product Hunt when it launched.
        People kept using it, so in 2026 we rebuilt it with a much bigger catalog. You can read{" "}
        <a href="/blog/introducing-giftpicker-2-0" style={linkStyle}>
          the full story on our blog
        </a>
        .
      </p>

      <h2 style={sectionHeadingStyle}>How we choose gifts</h2>
      <p style={paragraphStyle}>
        Our team picks every gift by hand, from more than 800 brands. We look for things people will be excited to open,
        we check the price and the store link, and we take gifts out when they sell out or something better comes along.
      </p>
      <p style={paragraphStyle}>
        The quiz then ranks the catalog by how well each gift fits your answers. What the person is into counts the most.
      </p>

      <h2 style={sectionHeadingStyle}>How we make money</h2>
      <p style={paragraphStyle}>
        Some of our links pay us a commission when you buy, at no extra cost to you. {AFFILIATE_DISCLOSURE} Brands can
        also pay for a sponsored placement, which is always labeled. A sponsored gift has to pass the same review as
        every other gift, and it only shows up for people it fits.
      </p>

      <h2 style={sectionHeadingStyle}>Contact us</h2>
      <p style={paragraphStyle}>
        Have a question, a broken link to report, or a gift we should know about? Email{" "}
        <a href="mailto:hello@giftpicker.io" style={linkStyle}>
          hello@giftpicker.io
        </a>
        . If you make a product you'd like us to consider, you can{" "}
        <a href="/brands" style={linkStyle}>
          submit it for a free review
        </a>
        .
      </p>
    </LegalShell>
  );
}
