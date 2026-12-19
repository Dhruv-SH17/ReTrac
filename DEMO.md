# ReTrac demo

A tour of [ReTrac](README.md) in screenshots, using sample roadmaps.

## Your roadmaps

Keep as many paths as you like, each with its progress.

![The home page, listing three roadmaps and how much of each is done](docs/images/home.png)

## A roadmap

The main path runs down the middle, with branches off to the sides. Branches can have branches of their own. Anything past its target date turns red.

![A web development roadmap with branches on both sides and one overdue item in red](docs/images/roadmap.png)

## Details

Click an item to read its description and see its images.

![An open item showing a description and a diagram](docs/images/details.png)

## Collapsed branches

Click a branch's heading to fold it away. It still shows how much is done.

![The same roadmap with every branch collapsed to its title and progress](docs/images/collapsed.png)

## Edit mode

Nothing can be moved or changed until edit mode is on. Then you can drag an item by its handle, and a blue line shows where it will land. The app handles the spacing and lines, so items never overlap.

![Edit mode, with an item being dragged to a new place in its branch](docs/images/edit.png)

Each item can have a description, a target date and images. Images are compressed in the browser before upload.

![The form for editing an item, with a title, description, target date and image](docs/images/item.png)

## On a phone

Branches move underneath their item.

<img src="docs/images/phone.png" alt="The roadmap on a phone, with branches indented under their items" width="320">

## With Claude

ReTrac has its own MCP server, so you can connect it to Claude and ask for things like:

> Make me a roadmap for learning guitar, with target dates and a side branch for music theory.

Claude creates the roadmap in your account and replies with a link to it. It can also update, reorganise and delete roadmaps when you ask. See [Connect Claude](README.md#connect-claude) for the setup.
