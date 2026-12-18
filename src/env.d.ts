/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    cms: {
      site: () => Promise<import('./lib/content').Site>;
      services: () => Promise<import('./lib/content').Service[]>;
      projects: () => Promise<import('./lib/content').Project[]>;
    };
  }
}
