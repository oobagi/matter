import { SignIn } from "../../src/screens/sign-in.tsx";

export default { title: "Sign in" };

export const Desktop = {
  viewport: { width: 1280, height: 800 },
  render: () => <SignIn />,
};

export const Mobile = {
  viewport: { width: 390, height: 844 },
  render: () => <SignIn />,
};
