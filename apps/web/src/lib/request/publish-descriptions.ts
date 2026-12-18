import { stripContactInfo } from "@/lib/membership/contact-filter";
import type { AssistantTurn } from "@/lib/request-assistant-contract";
import { appendUserNote } from "./user-note";

// EditRequestForm reads this section from the original description on later edits.
const ANSWER_HEADING = "\n\nVerdiğim ek bilgiler:\n";
export const PUBLISH_DESCRIPTION_LIMIT = 10_000; // parseCreateRequestInput caps both descriptions.

function cleanLine(text: string) {
  return stripContactInfo(text.replace(/\s+/gu, " ")).trim();
}

function addReplies(description: string, professionalText: string, answers: string) {
  if (!answers) return { description, professionalDescription: professionalText };
  // Bullets become seller criteria without displacing the offer instruction
  // in splitEditorialRequestDescription. Keep the edit marker in the source.
  return {
    description: description.trimEnd() + ANSWER_HEADING + answers,
    professionalDescription: professionalText.trimEnd() + "\n\n" + answers,
  };
}

/** The stored buyer note has already been separated by splitUserNote.
 * Only regenerate on substantive edits so existing offers remain valid. */
export function rebuildDescriptionsWithReplies(professionalText: string, savedBody: string) {
  const index = savedBody.indexOf(ANSWER_HEADING);
  const answers = index < 0 ? "" : stripContactInfo(savedBody.slice(index + ANSWER_HEADING.length));
  if (answers && professionalText.endsWith(ANSWER_HEADING + answers)) {
    return { description: professionalText, professionalDescription: professionalText };
  }
  return addReplies(professionalText, professionalText, answers);
}

/** The seller, buyer and offer form prefer professionalDescription. Keep
 * their criteria in sync with the buyer's published, non-skipped replies. */
export function buildPublishDescriptions(input: {
  description: string;
  professionalText: string;
  replies: readonly AssistantTurn[];
  userNote: string;
}) {
  const lines = new Set<string>();
  for (const turn of input.replies) {
    if (turn.skipped) continue;
    const answer = cleanLine(turn.answer);
    if (answer) lines.add(`• ${[cleanLine(turn.question), answer].filter(Boolean).join(" ")}`);
  }
  const bodies = addReplies(input.description, input.professionalText, [...lines].join("\n"));
  const description = appendUserNote(bodies.description, input.userNote);
  const professionalDescription = appendUserNote(bodies.professionalDescription, input.userNote);
  if (description.length > PUBLISH_DESCRIPTION_LIMIT || professionalDescription.length > PUBLISH_DESCRIPTION_LIMIT) return null;
  return { description, professionalDescription };
}
