--
-- PostgreSQL database dump
--

\restrict 5lcVixyUUqofAobdcuvBWHfnLj8clE1PMlIEP5YuMcXScSIy4fG017yqeSwneHW

-- Dumped from database version 16.15
-- Dumped by pg_dump version 16.15

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: ExpenseCategory; Type: TYPE; Schema: public; Owner: sidi_ali
--

CREATE TYPE public."ExpenseCategory" AS ENUM (
    'STANDARD',
    'EXCEPTIONAL',
    'AVANCE'
);


ALTER TYPE public."ExpenseCategory" OWNER TO sidi_ali;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: expenses; Type: TABLE; Schema: public; Owner: sidi_ali
--

CREATE TABLE public.expenses (
    id integer NOT NULL,
    amount numeric(12,3) NOT NULL,
    date timestamp(3) without time zone NOT NULL,
    reason text NOT NULL,
    "hasInvoice" boolean NOT NULL,
    category public."ExpenseCategory" DEFAULT 'STANDARD'::public."ExpenseCategory" NOT NULL,
    "employeeName" text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


ALTER TABLE public.expenses OWNER TO sidi_ali;

--
-- Name: expenses_id_seq; Type: SEQUENCE; Schema: public; Owner: sidi_ali
--

CREATE SEQUENCE public.expenses_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.expenses_id_seq OWNER TO sidi_ali;

--
-- Name: expenses_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sidi_ali
--

ALTER SEQUENCE public.expenses_id_seq OWNED BY public.expenses.id;


--
-- Name: incomes; Type: TABLE; Schema: public; Owner: sidi_ali
--

CREATE TABLE public.incomes (
    id integer NOT NULL,
    amount numeric(12,3) NOT NULL,
    "tpeAmount" numeric(12,3) DEFAULT 0 NOT NULL,
    date timestamp(3) without time zone NOT NULL,
    reason text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


ALTER TABLE public.incomes OWNER TO sidi_ali;

--
-- Name: incomes_id_seq; Type: SEQUENCE; Schema: public; Owner: sidi_ali
--

CREATE SEQUENCE public.incomes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.incomes_id_seq OWNER TO sidi_ali;

--
-- Name: incomes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sidi_ali
--

ALTER SEQUENCE public.incomes_id_seq OWNED BY public.incomes.id;


--
-- Name: expenses id; Type: DEFAULT; Schema: public; Owner: sidi_ali
--

ALTER TABLE ONLY public.expenses ALTER COLUMN id SET DEFAULT nextval('public.expenses_id_seq'::regclass);


--
-- Name: incomes id; Type: DEFAULT; Schema: public; Owner: sidi_ali
--

ALTER TABLE ONLY public.incomes ALTER COLUMN id SET DEFAULT nextval('public.incomes_id_seq'::regclass);


--
-- Data for Name: expenses; Type: TABLE DATA; Schema: public; Owner: sidi_ali
--

COPY public.expenses (id, amount, date, reason, "hasInvoice", category, "employeeName", "createdAt", "updatedAt") FROM stdin;
1	100.000	2026-09-10 00:00:00	Test	f	AVANCE	CHAABOUN	2026-09-10 22:11:03.328	2026-09-10 22:11:03.328
2	12.000	2026-09-10 00:00:00	AV	f	AVANCE	FOULEN	2026-09-10 22:13:11.399	2026-09-10 22:13:11.399
\.


--
-- Data for Name: incomes; Type: TABLE DATA; Schema: public; Owner: sidi_ali
--

COPY public.incomes (id, amount, "tpeAmount", date, reason, "createdAt", "updatedAt") FROM stdin;
1	1000.000	0.000	2026-09-10 00:00:00	Recette	2026-09-10 22:10:30.843	2026-09-10 22:10:30.843
\.


--
-- Name: expenses_id_seq; Type: SEQUENCE SET; Schema: public; Owner: sidi_ali
--

SELECT pg_catalog.setval('public.expenses_id_seq', 2, true);


--
-- Name: incomes_id_seq; Type: SEQUENCE SET; Schema: public; Owner: sidi_ali
--

SELECT pg_catalog.setval('public.incomes_id_seq', 1, true);


--
-- Name: expenses expenses_pkey; Type: CONSTRAINT; Schema: public; Owner: sidi_ali
--

ALTER TABLE ONLY public.expenses
    ADD CONSTRAINT expenses_pkey PRIMARY KEY (id);


--
-- Name: incomes incomes_pkey; Type: CONSTRAINT; Schema: public; Owner: sidi_ali
--

ALTER TABLE ONLY public.incomes
    ADD CONSTRAINT incomes_pkey PRIMARY KEY (id);


--
-- PostgreSQL database dump complete
--

\unrestrict 5lcVixyUUqofAobdcuvBWHfnLj8clE1PMlIEP5YuMcXScSIy4fG017yqeSwneHW

