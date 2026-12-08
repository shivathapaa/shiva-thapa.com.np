/**
 * Every long-form part by the name MDX content uses, plus Link for Markdown links. Each page that
 * renders MDX passes this one map, so a part written for one kind of page works in every other.
 * Evidence is not here: Base.astro appends it to every page.
 */
import Link from '../ui/Link.astro';
import Callout from './Callout.astro';
import CodeTabs from './CodeTabs.astro';
import DatePickerDemo from './DatePickerDemo.astro';
import Diagram from './Diagram.astro';
import FamilyApp from './FamilyApp.astro';
import Figure from './Figure.astro';
import Gallery from './Gallery.astro';
import Install from './Install.astro';
import Lineage from './Lineage.astro';
import Metric from './Metric.astro';
import ModuleGraph from './ModuleGraph.astro';
import Sidenote from './Sidenote.astro';
import StoreLinks from './StoreLinks.astro';

export const MDX_COMPONENTS = {
  Callout,
  CodeTabs,
  DatePickerDemo,
  Diagram,
  FamilyApp,
  Figure,
  Gallery,
  Install,
  Lineage,
  Metric,
  ModuleGraph,
  Sidenote,
  StoreLinks,
  a: Link,
};
