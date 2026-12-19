import Home from "./HomePage";
import { homepageMetadata, homepageIntegrationGuides } from "./homepage-locale";

export const metadata = homepageMetadata("en");
export default function Page() { return <Home integrationGuides={homepageIntegrationGuides("en")} />; }
