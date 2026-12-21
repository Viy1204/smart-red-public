import { mock } from "bun:test";
import * as obsidianMock from "./obsidian-mock";

mock.module("obsidian", () => obsidianMock);
