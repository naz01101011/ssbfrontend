import React, { Suspense, lazy, useEffect, useRef, useState } from "react";
import { BrowserRouter as Router, Switch, Route } from "react-router-dom";
import AppHeader from "./components/AppHeader";
import Home from "./pages/Home";
import Article from "./pages/Article";
import NotFound from "./pages/NotFound";
import AdsContext from "./context/AdsContext";
import Client from "./components/Client";
import AppFooter from "./components/AppFooter";
import CookieConsent from "react-cookie-consent";
import ConsentContext from "./context/ConsentContext";
import { hasTrackingConsent, initAnalytics, loadTracking } from "./consent";
import { removeEdgeMeta, removeEdgeStructuredData } from "./edgeMeta";
import { Link, useHistory, useLocation } from "react-router-dom";

// Visitors mostly land on the home page or an article; those are in the main
// bundle. The other pages (and what only they use, like the calendar) load
// when first opened.
const Stiri = lazy(() => import("./pages/Stiri"));
const Contact = lazy(() => import("./pages/Contact"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Cookies = lazy(() => import("./pages/Cookies"));
const Search = lazy(() => import("./pages/Search"));
const Arhiva = lazy(() => import("./pages/Arhiva"));
const NewsroomPage = lazy(() => import("./pages/NewsroomPage"));
const Echipa = lazy(() => import("./pages/Echipa"));

// The edge function puts a page's own tags into the HTML so crawlers see them.
// Once the app has rendered its own, those must go, otherwise the page would
// carry every tag twice. Articles clear them themselves when their data has
// loaded (see Article.jsx); every other page's tags are in place from the first
// render. Navigating anywhere within the app always clears them.
const ARTICLE_PATH = /^\/stiri\/[^/]+/;

// Following a link opens the new page at its top. (The app changes pages
// without a page load, so the browser would otherwise keep the scroll
// position.) Back/forward are left to the browser, which restores where the
// reader was.
const ScrollToTop = () => {
  const { pathname } = useLocation();
  const history = useHistory();
  useEffect(() => {
    if (history.action !== "POP") window.scrollTo(0, 0);
  }, [pathname, history]);
  return null;
};

const EdgeMetaCleanup = () => {
  const { pathname } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      if (!ARTICLE_PATH.test(pathname)) removeEdgeMeta();
      return;
    }
    removeEdgeMeta();
    removeEdgeStructuredData();
  }, [pathname]);
  return null;
};

function App() {
  const adsquery = '*[_type == "banner"] | order(publishedAt desc)';

  const [ads, setAds] = useState({});
  const [consent, setConsent] = useState(hasTrackingConsent);

  const fetchAds = () => {
    Client.fetch(adsquery).then((res) => setAds(res));
  };

  // console.log(ads)

  useEffect(() => {
    fetchAds();
  }, []);

  useEffect(() => {
    initAnalytics();
  }, []);

  useEffect(() => {
    if (consent) loadTracking();
  }, [consent]);

  return (
    <AdsContext.Provider value={ads}>
      <ConsentContext.Provider value={consent}>
      <Router>
        <ScrollToTop />
        <EdgeMetaCleanup />
        <AppHeader />
        {/* while a page's code loads: an empty <main>, which keeps the
            footer below the fold like any page that is still loading */}
        <Suspense fallback={<main />}>
        <Switch>
          <Route exact path="/" component={Home} />
          <Route exact path="/contact" component={Contact} />
          <Route exact path="/confidentialitate" component={Privacy} />
          <Route exact path="/cookies" component={Cookies} />
          <Route exact path="/search" component={Search} />
          <Route exact path={["/despre-noi", "/politica-editoriala"]} component={NewsroomPage} />
          <Route exact path="/echipa" component={Echipa} />
          <Route exact path="/stiri/:article_slug" component={Article} />
          <Route exact path="/stiri" component={Stiri} />
          <Route exact path={["/arhiva", "/arhiva/:y/:m", "/arhiva/:y/:m/:d"]} component={Arhiva} />
          <Route path='/sitemap' component={() => {
              window.location.href = 'https://sitemap.stiridesibiu.ro/sitemap';
              return null;
          }}/>
          <Route component={NotFound} />
        </Switch>
        </Suspense>
        <AppFooter />
        <CookieConsent
          location="bottom"
          buttonText="Accept"
          enableDeclineButton
          declineButtonText="Refuz"
          onAccept={() => setConsent(true)}
          onDecline={() => setConsent(false)}
          style={{ color: "var(--banner-fg, #888)", background: "var(--banner-bg, #FFF)", border: "2px solid #888", borderRadius: "10px", margin: "10px", width: "auto", right: "0", left: "auto" }}
          buttonStyle={{
            background: "#f4511e",
            color: "#fff",
            fontSize: "13px"
          }}
          declineButtonStyle={{
            background: "var(--banner-bg, #fff)",
            color: "var(--banner-fg, #888)",
            border: "1px solid #888",
            fontSize: "13px"
          }}
          expires={365}
          debug={false}
        >
          Acest site foloseste cookies pentru statistici si publicitate
          doar daca esti de acord. Poti refuza fara a pierde accesul la continut. Vezi aici{" "}
          <Link className="orange-text text-darken-4" to="/cookies">
            Politica de Cookies
          </Link>.{" "}
          Citeste si{" "}
          <Link className="orange-text text-darken-4" to="/confidentialitate">
            Politica de Confidențialitate
          </Link>{" "}
          pentru a intelege cum folosim datele personale.
        </CookieConsent>
      </Router>
      </ConsentContext.Provider>
    </AdsContext.Provider>
  );
}

export default App;
