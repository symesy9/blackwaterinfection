import { BLACKWATER_X_URL } from "./blackwaterLinks";
import { HOME_PROJECT } from "./homeProjectInfo";
import { CONTACT_EMAIL } from "./navigation";
import { SOCIAL_LINKS } from "./socialLinks";

export type FaqItem = {
  id: string;
  category: string;
  question: string;
  answer: string;
};

const discordUrl =
  SOCIAL_LINKS.find((link) => link.id === "discord")?.url ??
  "https://discord.gg/rEwC9hVHXW";

/** FAQ records — update here as official project info changes. */
export const FAQ_ITEMS: FaqItem[] = [
  {
    id: "what-is-blackwater",
    category: "GENERAL",
    question: "What is Blackwater Labs / Infection Z-26?",
    answer: `${HOME_PROJECT.name} is the Blackwater Labs NFT project — ${HOME_PROJECT.supply} subjects, one infection, and a story shaped by the community inside it. ${HOME_PROJECT.tagline}. The collection is minted out. Follow official channels for transmissions.`,
  },
  {
    id: "mint-date",
    category: "COLLECTION",
    question: "Has the mint finished?",
    answer: `Yes. Blackwater Rats minted out. The mint opened on ${HOME_PROJECT.mintDate}. All ${HOME_PROJECT.supply} Rats are now in circulation on ${HOME_PROJECT.chain}.`,
  },
  {
    id: "mint-details",
    category: "COLLECTION",
    question: "What were the supply, price, and chain?",
    answer: `The collection is ${HOME_PROJECT.supply} Rats on ${HOME_PROJECT.chain}. The public mint price was ${HOME_PROJECT.mintPrice}. That mint is closed. View the collection on OpenSea, or build a holder grid with Flex Your Rats.`,
  },
  {
    id: "fcfs-apply",
    category: "FCFS",
    question: "Can I still apply for FCFS clearance?",
    answer:
      "No. The mint is closed, so FCFS applications are closed with it. Holders can view the collection on OpenSea or make a Flex Your Rats grid from the site.",
  },
  {
    id: "fcfs-guarantee",
    category: "FCFS",
    question: "Did FCFS approval guarantee a mint spot?",
    answer:
      "No. FCFS approval was mint eligibility only, and the mint was first come, first served. The collection is now minted out.",
  },
  {
    id: "whitelist",
    category: "WHITELIST",
    question: "How do I check an old whitelist entry?",
    answer:
      "The public mint is closed, so the live clearance checker is no longer a mint tool. Historical whitelist records stay in the lab's admin records.",
  },
  {
    id: "flex-rats",
    category: "TOOLS",
    question: "What is Flex Your Rats?",
    answer:
      "Flex Your Rats (/flex) builds a shareable grid from the Blackwater Rats in the Ethereum wallets you enter. It does not connect a wallet or send a transaction. The grid can be downloaded and posted on X.",
  },
  {
    id: "infect-me",
    category: "TOOLS",
    question: "What is Infect Me?",
    answer:
      "Infect Me (/infection) is the Blackwater Infection Station — upload your NFT PFP to generate an infected version and share the outbreak. It is a separate experience from the holder grid.",
  },
  {
    id: "social",
    category: "COMMUNITY",
    question: "Where can I follow Blackwater for updates?",
    answer: `Official channels: X (${BLACKWATER_X_URL}) and Discord (${discordUrl}). These are linked in the site navigation under Social.`,
  },
  {
    id: "contact",
    category: "COMMUNITY",
    question: "How do I contact the team?",
    answer: `For enquiries, email ${CONTACT_EMAIL}. You can also reach the team through official X and Discord.`,
  },
  {
    id: "roadmap-logs",
    category: "GENERAL",
    question: "Where are the roadmap and facility logs?",
    answer:
      "Roadmap and Recovered Logs sections are coming soon on the site. Official project updates will continue on X and Discord in the meantime.",
  },
];
