import type { Mode } from "./catalog";

export type Input = {
  Model: string;
  Prompt: string;
  Format: string;
  Refs: number[];
};
export type Take = {
  VideoStatus?: string;
  ID: string;
  Input: Input;
  File: string;
  Cost: number;
  Due: number;
  Failed: boolean;
};
export type Shot = { ID: string; Selected: string; Takes: Take[] };
export type Episode = { ID: string; Name: string; Shots: Shot[] };
export type Project = { ID: string; Name: string; Episodes: Episode[] };
export type ResponseData = {
  User: string;
  Users: string[];
  ID: string;
  Models: { ID: string; Name: string; Kind: Mode; Price: number }[];
  State: {
    Revision: number;
    Projects: Project[];
    Available: number;
    Reserved: number;
    Ledger: { Reason: string; Available: number; Reserved: number }[];
  };
};

export type Command =
  | { Action: "login"; Email: string; Code: string }
  | { Action: "project" | "episode"; Name: string; Parent: string }
  | { Action: "renameProject"; Parent: string; Name: string }
  | { Action: "renameEpisode"; Parent: string; Episode: string; Name: string }
  | { Action: "deleteEpisode"; Parent: string; Episode: string }
  | { Action: "deleteProject" | "shot"; Parent: string }
  | { Action: "run"; Count?: number; Parent: string; Input: Input }
  | { Action: "select" | "deleteTake"; Parent: string; Take: string };
