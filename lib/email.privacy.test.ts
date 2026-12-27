import { expect, it, vi } from "vitest";
import { sendEmail } from "./email";

const sendMail = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail }) } }));

it("holds private material before SMTP, including links and file names", async () => {
  const mail = {from:"staff@example.test", to:"buyer@example.test", subject:"Honda Fit"};
  for (const part of [{subject:"ASNET"}, {text:"Be Forward"}, {html:'<a href="https://asnet2.com/">Enquire</a>'},
    {attachments:[{filename:"be-forward.jpg",content:Buffer.from("photo")}]}]) {
    await expect(sendEmail({...mail, ...part})).rejects.toThrow("Private content withheld");
  }
  expect(sendMail).not.toHaveBeenCalled();
  await sendEmail({...mail, text:"Your weekly matches"});
  expect(sendMail).toHaveBeenCalledOnce();
});
