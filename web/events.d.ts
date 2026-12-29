/** Lets a page listen to what happens. `Events` has the name of each event, and what its listeners get. */
export class Evented<Events> {
  on<Name extends keyof Events>(type: Name, listener: (this: this, event: Events[Name]) => void): this;
  on(type: string, listener: (this: this, event: any) => void): this;
  once<Name extends keyof Events>(type: Name, listener: (this: this, event: Events[Name]) => void): this;
  once(type: string, listener: (this: this, event: any) => void): this;
  /** Without a listener, this is a promise of the event. */
  once<Name extends keyof Events>(type: Name): Promise<Events[Name]>;
  once(type: string): Promise<any>;
  off<Name extends keyof Events>(type: Name, listener: (this: this, event: Events[Name]) => void): this;
  off(type: string, listener: (this: this, event: any) => void): this;
  /** Whether anything listens to this. */
  listens(type: string): boolean;
  fire(type: string, event?: object): this;
}
