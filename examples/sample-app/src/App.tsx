import { useState } from "react";
import { Dashboard } from "./screens/dashboard.tsx";
import { SignIn } from "./screens/sign-in.tsx";

export function App() {
  const [signedIn, setSignedIn] = useState(false);
  return signedIn ? <Dashboard onSignOut={() => setSignedIn(false)} /> : <SignIn onSubmit={() => setSignedIn(true)} />;
}
