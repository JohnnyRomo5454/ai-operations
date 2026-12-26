# Another company

**English** · [Español](new-company.es.md)

A company is one file. There are two: [Larkmere Painting](../companies/larkmere.ts), the one of the demo, and [Fernhollow Window Care](../companies/fernhollow.ts), that cleans windows. The second one is there to prove that the first sentence is true: its tests take a whole job from the first message to the payment, in both languages, and look for any word of a painter.

## Steps
1. Copy `companies/fernhollow.ts` with another name, and change it.
2. In `companies/mine.ts`, point to it.
3. `npm run check`. A test looks for what is missing: an extra without its question, a price in an answer that is not in the list.
4. `npm run build:office && npm start`.

With a real model, that is all. The rules that the demo uses to understand are of a painter: another trade without a model would need its own, as `larkmere.words.ts`, and that is a long work.

## What is in the file

| | |
|---|---|
| `items` | What they sell: its name for one and for many, how it is written in the quote, the price in cents, and the hours of a crew for one unit. The hours decide how many days a job takes |
| `asks`, `takes`, `extra` | What changes a price. A window *asks* if it is also cleaned inside. The *extra* is another line, once for each window |
| `questions` | How each one is asked, and how it is told afterwards: “inside too” |
| `topics` | What the assistant may answer, with the exact words of the company. `{window}` is replaced by its price in the list |
| `notOurs` | What is said when they ask for something of another trade |
| `days`, `open`, `close`, `crews` | When they work, and how many jobs at the same time |
| `rules` | The limits of the owner on the first day. After that they are changed on the screen |

## The questions to ask your client
In this order, and in one conversation:

1. What are the ten things that you are asked for the most, and how much do they cost?
2. What do you always have to ask before giving a price?
3. What do people ask that is not a price? How do you answer?
4. What work do you say no to?
5. What days and hours do you work, and how many teams do you have?
6. Up to what amount would you let a quote leave without seeing it?
7. Do you give discounts? Up to what percent without thinking about it?
8. When somebody does not answer, how many times do you write again?

Ask also for ten real conversations, with the names removed. They are the best test: write them to the assistant and look at what it understands.

## What needs code
- Another way to charge: by the hour, with a minimum, with different prices by zone.
- Another step: a visit before the quote, a deposit, a signature.
- A price that depends on two things at once.

The steps are in one function, [`next.ts`](../packages/engine/src/next.ts). Adding one is: saying there when it goes, in `rules.ts` who may take it, in `engine.ts` how it is done, and its sentences in `voice.ts` and `tell.ts`. If one is forgotten, it does not compile, or the first test says so.
