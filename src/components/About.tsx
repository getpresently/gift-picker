import { AppLink, LINK } from "./Blog";
import { Heading, Lead, Text, TextPage } from "./TextPage";

/** /about: who runs GiftPicker, how gifts are chosen, and how to reach us. */
export function AboutPage() {
  return (
    <TextPage title="About us">
      <Lead>
        GiftPicker is a free gift finder. You answer five quick questions about the person you're shopping for, and we
        show you gifts that suit them, with a price and a link to buy each one.
      </Lead>

      <Heading>How it started</Heading>
      <Text>
        GiftPicker began in 2021 as a side project by a team of interns at{" "}
        <a href="https://getpresently.com" target="_blank" rel="noopener" style={LINK}>
          Presently
        </a>
        , which started as a group gifting platform. It was #3 Product of the Day on Product Hunt when it launched.
        People kept using it, so in 2026 we rebuilt it with a much bigger catalog. You can read{" "}
        <AppLink to="/blog/introducing-giftpicker-2-0" style={LINK}>
          the full story on our blog
        </AppLink>
        .
      </Text>

      <Heading>How we choose gifts</Heading>
      <Text>
        Our team picks every gift by hand, from more than 800 brands. We look for things people will be excited to
        open, we check the price and the store link, and we take gifts out when they sell out or something better comes
        along.
      </Text>
      <Text>
        The quiz then ranks the catalog by how well each gift fits your answers. What the person is into counts the
        most.
      </Text>

      <Heading>Contact us</Heading>
      <Text>
        Have a question, a broken link to report, or a gift we should know about? Email{" "}
        <a href="mailto:hello@giftpicker.io" style={LINK}>
          hello@giftpicker.io
        </a>
        . If you make a product you'd like us to consider, you can{" "}
        <AppLink to="/brands" style={LINK}>
          submit it for a free review
        </AppLink>
        .
      </Text>
    </TextPage>
  );
}
