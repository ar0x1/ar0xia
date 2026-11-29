export interface DialogueChoice {
  label: string;
  next?: string;
  action?: string;
  condition?: string;
}
export interface DialogueNode {
  speaker: string;
  text: string;
  choices: readonly DialogueChoice[];
}
export type DialogueLibrary = Readonly<Record<string, DialogueNode>>;
/** Deterministic, conditional branching dialogue. Presentation only observes the current node. */
export class DialogueService {
  public current: {
    id: string;
    speaker: string;
    text: string;
    choices: readonly DialogueChoice[];
  } | null = null;
  public constructor(
    private nodes: DialogueLibrary,
    private condition: (key: string) => boolean,
    private action: (key: string) => boolean,
    private changed: () => void,
  ) {}
  public open(id: string): void {
    const node = this.nodes[id];
    if (!node) return;
    this.current = {
      id,
      speaker: node.speaker,
      text: node.text,
      choices: node.choices.filter(
        (c) => !c.condition || this.condition(c.condition),
      ),
    };
    this.changed();
  }
  public choose(index: number): void {
    const choice = this.current?.choices[index];
    if (!choice) return;
    if (choice.condition && !this.condition(choice.condition)) return;
    if (choice.action && !this.action(choice.action)) return;
    if (choice.next) this.open(choice.next);
    else this.close();
  }
  public close(): void {
    this.current = null;
    this.changed();
  }
}
