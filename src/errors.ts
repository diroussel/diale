/** Everything that is wrong with a diagram file, so that it can be fixed in one go. */
export class DiagramError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(
      `The diagram has ${issues.length === 1 ? 'a problem' : 'problems'}:\n- ${issues.join('\n- ')}`,
    );
    this.name = 'DiagramError';
    this.issues = issues;
  }
}
