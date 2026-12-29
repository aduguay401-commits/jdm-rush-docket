import { permanentRedirect } from "next/navigation";

export default function RetiredMessages() {
  permanentRedirect("/account/find");
}
