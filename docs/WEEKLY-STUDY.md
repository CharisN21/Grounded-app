# Weekly study

Open **Learn, then Weekly study**. The Today page also shows what to study next.

- **Study now** suggests the next step for the minutes you have.
- **Deep dive** is a longer session on one topic (see below).
- **Topics** holds each topic's lessons, test, notes and saved work.
- **My sources** keeps your lecture notes and links by week and topic.
- **Folder** lists every week by its dates. Use **Add a week file** to add a new one.
- **Progress** compares what you covered with what the plan suggests by today.

## Adding a week

Either press **Add a week file** in Folder, or, if you host the app, put the file in `public/weeks/`, add its path as `file` for that week in `public/weeks/plan.json`, and rebuild.

A topic's score is 30% lessons, 40% best test and 30% checked notes. Notes that are not checked count for half.

## Deep dive

Choose a topic, a total time (1 to 12 hours), bursts of 30 or 45 minutes and a break length. Each burst is learning followed by a short test, then a break. About a third of the bursts go to writing a memo, essay or short paper. The session ends with a review.

- It never moves on by itself. A soft sound plays when a step's time ends.
- Pause, close the app or finish early at any time. The next dive on a topic starts with the parts you have not tested yet.
- Saved dives appear under Deep dive, in the topic's saved work, in Folder, in Progress and in the learning journal. They do not change the weekly score.

A topic in a week file can carry a detailed guide in an optional `deep` field:

    "deep": {
      "question": "",
      "blocks": [{ "title": "", "aim": "", "read": [{ "name": "", "look": "", "url": "https://" }], "do": "",
                   "check": [{ "kind": "Recall | Explain | Apply | Work it out | Scenario", "q": "", "points": [""] }] }],
      "write": [{ "kind": "Memo", "title": "", "reader": "", "brief": "", "outline": [""], "words": "", "checklist": [""] }]
    }

`url` is optional. Without `deep`, Grounded makes a simpler guide from the topic's lessons, sources and questions.
