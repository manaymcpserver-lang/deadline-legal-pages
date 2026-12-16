import Home from "./HomePage";
import { homepageMetadata, homepageTaskGuides } from "./homepage-locale";

export const metadata = homepageMetadata("en");
export default function Page() { return <Home taskGuides={homepageTaskGuides("en")} />; }
