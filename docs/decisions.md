# Decisions

**English** · [Español](decisions.es.md)

What was chosen, why, and what it costs.

## The AI only reads
A model that writes quotes is right almost always, and “almost” is not enough with money. So it fills in a form with what the customer meant, and the form has no field for a price, a total or a date that was not offered. **What it costs:** every new thing that a customer can ask for needs a place in the form and a rule.

## The messages are sentences written by a person
Each one can be read, translated and corrected before anybody gets it. None of them promises something that the company does not do. **What it costs:** the assistant sounds correct and not brilliant, and does not improvise.

## Events, and not a table with the present
A table that is updated forgets how it got there. With events, the record and the reasons are not an extra: they are the data. **What it costs:** more space (some 6 kB for each job) and one more idea to learn for whoever reads the code.

## `next` in the place of a queue of tasks
A queue has to be kept in agreement with reality: tasks that are left over, that are missing, that run twice. Here what is next is calculated each time from what happened. **What it costs:** after each step all the job is looked at again. It takes microseconds.

## One program and one file
A small company does not have who looks after a cluster. SQLite in one file is copied, moved and restored as any other file, and holds thirty thousand jobs without effort. **What it costs:** one server at a time. If the machine fails, it has to be started on another one with the last copy. To have two machines working at once, the store and the lock would have to go to a database such as Postgres. The engine would not change: it only asks for `load` and `append`.

## No framework on the server
The doors are a dozen, and each one is a few lines. Node already has what is needed: HTTP, SQLite, signatures and passwords. The server does not depend on anybody's package, so there is nothing to update in a hurry. **What it costs:** what a framework gives for free is written and tested here: limits of size, headers, addresses that are not addresses.

## A decision has two buttons, not a chat
The owner is painting a wall when the alert arrives. What has to be decided comes with its data and is solved with one touch, or opens the exact screen. **What it costs:** what does not fit in a button, such as putting a price, needs the screen.

## The owner's limits are few
An amount, a percent, how many times to insist and until what hour. Ten more would cover more cases, and nobody would know what happens. **What it costs:** there are companies that will need one more, and that is a change in the code.

## Agents are permissions
“Sales” and “Billing” are not four AIs that talk to each other. They are four lists of what may be done, with a name that a person understands, that can be paused one by one. **What it costs:** it is less spectacular than four robots talking.

## Rest, and not delete
Jobs that ended long ago leave the memory and the screens, and never the database. The customer of three years ago writes “the same as last time” and their job is there. **What it costs:** looking for an old one is one more touch.

## The demo has no server
It runs whole inside the page, with the same engine. It cannot be down, nobody pays for each visit, and what a visitor writes does not leave their browser. **What it costs:** the demo does not prove the network. The tests of the server do.

## Languages, side by side
Each text has its English and its Spanish in the same line of code. Forgetting one does not compile. **What it costs:** a third language means touching those lines.
