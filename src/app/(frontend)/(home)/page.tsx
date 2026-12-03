import AboutSection from '@/components/AboutSection'
import ConnectSection from '@/components/ConnectSection'
import DashboardSection from '@/components/DashboardSection'
import FAQSection from '@/components/FAQSection'
import Features from '@/components/FeatureSection'
import FinalCTA from '@/components/FinalCTA'
import Footer from '@/components/Footer'
import Hero from '@/components/Hero'
import Navbar from '@/components/Navbar'
import PricingSection from '@/components/PricingSection'
import Testimonials from '@/components/Testimonials'


const page = () => {
  return (
    <div>
      <Navbar />
      <Hero />
      <Features />
      <PricingSection />
      <AboutSection />
      <DashboardSection />
      <FAQSection />
      <Testimonials />
      <FinalCTA />
      <ConnectSection />
      <Footer />
    </div>
  )
}

export default page