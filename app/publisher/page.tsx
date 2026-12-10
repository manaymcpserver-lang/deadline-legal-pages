import { LegalPage } from "../components/LegalPage";
import { legalMetadata } from "../components/legal-metadata";

const title = "Nonlate Publisher";
const description = "Nonlate’s internal workspace for creating, scheduling, and measuring its social media posts.";

export const metadata = legalMetadata(title, description, "/publisher/");

export default function PublisherPage() {
  return (
    <LegalPage eyebrow="Nonlate" title={title} description={description}>
      <h2>How we use the publisher</h2>
      <p>
        Nonlate is developing this workspace for its own marketing. We prepare original product demos, short videos,
        and photo carousels, choose the accounts and times for each post, and review performance after publication.
      </p>
      <div className="support-grid">
        <section className="support-card">
          <h3>Account authorization</h3>
          <p>The account owner grants access through the social platform. Publishing and insights depend on the permissions that platform approves.</p>
        </section>
        <section className="support-card">
          <h3>Post scheduling and insights</h3>
          <p>The workspace sends reviewed media and captions to authorized destinations and reads the available performance metrics for those accounts.</p>
        </section>
      </div>
      <h2>Data and access</h2>
      <p>
        The workspace uses account identifiers, encrypted authorization tokens, drafts, posting schedules, and available post metrics to deliver these
        features. Access is restricted to the people operating Nonlate’s publishing workspace. Account owners can revoke access from their platform settings.
      </p>
      <h2>Contact</h2>
      <div className="email-card">
        <strong>support@nonlate.app</strong>
        <a className="button-primary" href="mailto:support@nonlate.app">Email support</a>
      </div>
    </LegalPage>
  );
}
