import { AFFILIATE_DISCLOSURE } from "../data/affiliate";
import { LINK } from "./Blog";
import { Heading, Lead, Text, TextPage } from "./TextPage";

/** The date the wording of /privacy or /terms last changed. */
const LAST_UPDATED = "October 24, 2026";

export function PrivacyPage() {
  return (
    <TextPage updated={LAST_UPDATED} title="Privacy Policy">
      <Lead>
        GiftPicker helps you find a gift without collecting more about you
        than it needs to. This page explains, plainly, what information we
        keep and why.
      </Lead>

      <Heading>No accounts</Heading>
      <Text>
        GiftPicker does not ask you to create an account. We do not ask for
        your name or any payment information. We only ask for an email
        address when you choose to give one: for a heads-up after a request,
        or to email yourself your saved gifts. Both are described below.
      </Text>

      <Heading>Your quiz answers</Heading>
      <Text>
        When you take the quiz, your answers (who the gift is for, their
        age, the occasion, their interests, the vibe you're going for, your
        budget, and any custom occasion you type in) are kept in your
        browser's session storage so we can show you results. If you use
        the Share link, those same answers are put into the URL so a
        friend who opens it sees the same picks.
      </Text>

      <Heading>Hearted gifts</Heading>
      <Text>
        Gifts you heart, or save, while browsing are kept in your browser's
        local storage on this device, so they're still there when you come
        back. You can remove them from the Saved list at any time.
      </Text>

      <Heading>Anonymous ID</Heading>
      <Text>
        We store a random, anonymous ID in your browser's local storage.
        It's attached to feedback, hearts, and requests you make, so we can
        tell distinct visitors apart. It is not linked to your name or any
        other identifying information, unless you choose to leave an email
        for a request heads-up.
      </Text>

      <Heading>Feedback you send us</Heading>
      <Text>
        When you report a problem with a gift using "Something off?", heart
        a gift, ask for more gifts in a category, or type a custom
        occasion, we send that action, the gift involved, your quiz
        answers, the anonymous ID above, and a timestamp to a Google Sheet
        through Google Apps Script. The GiftPicker team uses this to
        improve the catalog.
      </Text>

      <Heading>Analytics</Heading>
      <Text>
        We use Google Analytics to measure visits and interactions, such as
        page views, quiz steps, "Buy" clicks, and shares, using cookies. You
        can read Google's{" "}
        <a
          href="https://policies.google.com/privacy"
          target="_blank"
          rel="noopener noreferrer"
          style={LINK}
        >
          privacy policy
        </a>{" "}
        or install the{" "}
        <a
          href="https://tools.google.com/dlpage/gaoptout"
          target="_blank"
          rel="noopener noreferrer"
          style={LINK}
        >
          Google Analytics opt-out add-on
        </a>{" "}
        if you'd rather not be measured.
      </Text>

      <Heading>Hosting</Heading>
      <Text>
        The site is hosted on Cloudflare, which processes technical data
        such as your IP address and browser type to deliver and protect
        the site.
      </Text>

      <Heading>Affiliate links</Heading>
      <Text>
        GiftPicker participates in the Amazon Services LLC Associates
        Program. When you click through to Amazon, Amazon may set cookies
        to attribute purchases. Third parties, including Amazon, may place
        or recognize cookies on your browser and may collect information
        directly from you. Once you leave for a merchant's site, that
        merchant's own privacy policy applies. {AFFILIATE_DISCLOSURE}
      </Text>

      <Heading>Request heads-ups</Heading>
      <Text>
        When you ask us for more gifts like the ones you were shown, you can
        leave your email for a heads-up. We keep it with that request and use
        it only to send you one note when we add gifts for it. We don't add it
        to a mailing list or share it with anyone.
      </Text>

      <Heading>Emailing your saved gifts</Heading>
      <Text>
        If you ask us to email your saved gifts, we send that email to the
        address you type, through our email provider, Resend. We keep the
        address with a note of which gifts were in the list. If you also tick
        "Also send me gift ideas now and then," we may send you an occasional
        email with gift ideas, and each one will let you unsubscribe. We don't
        sell or share your address.
      </Text>

      <Heading>Brand submissions</Heading>
      <Text>
        If you submit a product through our For brands page, we keep the
        contact and product details you send so we can review it and reply.
        We don't use them for anything else.
      </Text>

      <Heading>We don't sell your information</Heading>
      <Text>GiftPicker does not sell personal information.</Text>

      <Heading>Children</Heading>
      <Text>
        GiftPicker is not directed to children under 13.
      </Text>

      <Heading>Questions or deletion requests</Heading>
      <Text>
        If you have questions about this policy, or you'd like us to
        delete feedback you submitted, email{" "}
        <a href="mailto:hello@giftpicker.io" style={LINK}>
          hello@giftpicker.io
        </a>
        .
      </Text>

      <Heading>Changes</Heading>
      <Text>
        If this policy changes, we'll post the update here with a new date.
      </Text>
    </TextPage>
  );
}

export function TermsPage() {
  return (
    <TextPage updated={LAST_UPDATED} title="Terms of Use">
      <Lead>
        GiftPicker is a free service that suggests gift ideas. These terms
        cover how the site works and what you should know before you buy.
      </Lead>

      <Heading>What GiftPicker does</Heading>
      <Text>
        Our suggestions reflect the GiftPicker team's editorial judgment
        and are provided for informational purposes.
      </Text>

      <Heading>Who sells the products</Heading>
      <Text>
        Products shown on GiftPicker are sold by independent third-party
        merchants. GiftPicker is not the seller and is not a party to any
        purchase. Merchants are solely responsible for their products,
        pricing, availability, shipping, returns, warranties, and product
        safety. Any issue with an order must be resolved with the
        merchant.
      </Text>

      <Heading>Prices and availability</Heading>
      <Text>
        Prices, availability, and product details can change at any time.
        Please confirm details on the merchant's site before buying.
      </Text>

      <Heading>Affiliate commissions</Heading>
      <Text>
        GiftPicker may earn a commission from purchases made through links
        on the site, at no extra cost to you. This does not change the
        price you pay. {AFFILIATE_DISCLOSURE}
      </Text>

      <Heading>Sponsored placements</Heading>
      <Text>
        Brands can pay for a sponsored placement. A sponsored gift has to
        pass the same editorial review as every other gift, appears only
        in results it matches, and is always labeled as sponsored.
      </Text>

      <Heading>No warranties</Heading>
      <Text>
        The site is provided "as is," without warranties of any kind.
        GiftPicker is not liable for any loss or damage arising from your
        use of the site or from any purchase made from a third-party
        merchant, to the fullest extent permitted by law.
      </Text>

      <Heading>Ownership</Heading>
      <Text>
        Site content, including its text, design, and the curated catalog,
        belongs to GiftPicker. Product names, images, and trademarks
        belong to their respective owners.
      </Text>

      <Heading>Changes to these terms</Heading>
      <Text>
        GiftPicker may update these terms from time to time. Continuing to
        use the site means you accept the current version.
      </Text>

      <Heading>Contact</Heading>
      <Text>
        Questions about these terms? Email{" "}
        <a href="mailto:hello@giftpicker.io" style={LINK}>
          hello@giftpicker.io
        </a>
        .
      </Text>
    </TextPage>
  );
}
