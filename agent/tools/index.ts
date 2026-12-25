// Every tool the agent has besides the browser. The key is the name it calls.
import add_listing from "./add_listing";
import add_note from "./add_note";
import answer_question from "./answer_question";
import apartment_context from "./apartment_context";
import ask_human from "./ask_human";
import assess_listing from "./assess_listing";
import begin_application from "./begin_application";
import decide_listing from "./decide_listing";
import finish_application from "./finish_application";
import get_listing from "./get_listing";
import init_workspace from "./init_workspace";
import list_queue from "./list_queue";
import read_listings from "./read_listings";
import record_reply from "./record_reply";
import save_message from "./save_message";
import save_settings from "./save_settings";
import scan_site from "./scan_site";
import write_report from "./write_report";
import load_skill from "./load_skill";
import type { Tool } from "../lib/tool";

export const TOOLS: Record<string, Tool> = {
  add_listing, add_note, answer_question, apartment_context, ask_human, assess_listing, begin_application, decide_listing, finish_application, get_listing, init_workspace, list_queue, load_skill, read_listings, record_reply, save_message, save_settings, scan_site, write_report,
};
